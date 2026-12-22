package app.clarals.miaupaciencia;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.media.AudioAttributes;
import android.media.SoundPool;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import android.os.Bundle;
import android.os.Build;
import android.graphics.Insets;
import android.graphics.Rect;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.View;
import android.os.PowerManager;
import android.view.Display;
import android.view.WindowManager;
import android.graphics.Color;
import android.webkit.*;
import java.io.ByteArrayInputStream;
import java.io.IOException;

public final class MainActivity extends Activity {
    private static final String GAME = "https://appassets.androidplatform.net/index.html";
    private static final int PICK_PNG = 231;
    private static final int MAX_IMPORT = 4 * 1024 * 1024;
    private WebView game;
    private static final String STOCK_FLIP_ROUTE = "https://appassets.androidplatform.net/native-stock-flip";
    private SoundPool stockSounds;
    private int stockFlip;
    private boolean stockFlipLoaded, stockFlipPending;

    private void loadStockSound() {
        AudioAttributes attributes = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_GAME).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        stockSounds = new SoundPool.Builder().setMaxStreams(2).setAudioAttributes(attributes).build();
        stockSounds.setOnLoadCompleteListener((pool, sample, status) -> {
            if (pool != stockSounds || sample != stockFlip) return;
            stockFlipLoaded = status == 0;
            if (stockFlipLoaded && stockFlipPending) playStockSound();
            stockFlipPending = false;
        });
        try (android.content.res.AssetFileDescriptor audio = getAssets().openFd("sounds/stock-flip.wav")) {
            stockFlip = stockSounds.load(audio, 1);
        } catch (IOException error) {
            android.util.Log.w("MiauPaciencia", "Cannot preload stock flip", error);
        }
    }

    private void playStockSound() {
        if (!foreground || stockSounds == null || stockFlip == 0) return;
        if (!stockFlipLoaded) { stockFlipPending = true; return; }
        stockSounds.play(stockFlip, 1f, 1f, 1, 0, 1f);
    }
    private int gestureLeft, gestureRight;
    private boolean playing;
    private boolean gestureProtection;

    private static final String UPDATE_ROUTE = "https://appassets.androidplatform.net/native-update";
    private static final String RELEASES = "https://github.com/claralimasilva/miau-paciencia/releases";
    private static final long UPDATE_TTL_MS = 12L * 60 * 60 * 1000;
    private boolean checkingUpdate, manualUpdateRequested, foreground;

    private static int[] stableVersion(String version) {
        if (version == null || !version.matches("(0|[1-9][0-9]{0,8})\\.(0|[1-9][0-9]{0,8})\\.(0|[1-9][0-9]{0,8})")) return null;
        String[] fields = version.split("\\.");
        return new int[]{Integer.parseInt(fields[0]), Integer.parseInt(fields[1]), Integer.parseInt(fields[2])};
    }

    private static int compareVersion(int[] first, int[] second) {
        for (int i = 0; i < 3; i++) {
            if (first[i] != second[i]) return Integer.compare(first[i], second[i]);
        }
        return 0;
    }

    private static String validatedTag(org.json.JSONObject release) throws IOException, org.json.JSONException {
        String tag = release.getString("tag_name");
        if (!tag.startsWith("v") || stableVersion(tag.substring(1)) == null
                || release.getBoolean("draft") || release.getBoolean("prerelease")
                || !release.getString("html_url").equals(RELEASES + "/tag/" + tag)) {
            throw new IOException("Invalid release");
        }
        String assetName = "Miau-Paciencia-" + tag + ".apk";
        org.json.JSONArray assets = release.getJSONArray("assets");
        int matching = 0;
        for (int i = 0; i < assets.length(); i++) {
            org.json.JSONObject asset = assets.getJSONObject(i);
            if (!assetName.equals(asset.optString("name"))) continue;
            Object size = asset.opt("size");
            if (!"uploaded".equals(asset.optString("state"))
                    || !(size instanceof Integer || size instanceof Long)
                    || asset.optLong("size") <= 0 || asset.optLong("size") > 150L * 1024 * 1024
                    || !asset.optString("digest").matches("sha256:[0-9a-fA-F]{64}")) {
                throw new IOException("Invalid APK metadata");
            }
            matching++;
        }
        if (matching != 1) throw new IOException("Missing or duplicated APK");
        return tag;
    }

    private static String fetchLatestTag() throws Exception {
        java.net.URL url = new java.net.URL("https://api.github.com/repos/claralimasilva/miau-paciencia/releases/latest");
        javax.net.ssl.HttpsURLConnection connection = (javax.net.ssl.HttpsURLConnection) url.openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(4000);
        connection.setReadTimeout(4000);
        connection.setRequestProperty("Accept", "application/vnd.github+json");
        connection.setRequestProperty("User-Agent", "Miau-Paciencia-Android");
        long deadline = android.os.SystemClock.elapsedRealtime() + 10000;
        try {
            if (connection.getResponseCode() != 200 || connection.getContentLengthLong() > 256 * 1024) {
                throw new IOException("Release unavailable");
            }
            try (InputStream stream = connection.getInputStream();
                    ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[4096];
                for (int count; (count = stream.read(buffer)) != -1;) {
                    if (bytes.size() + count > 256 * 1024 || android.os.SystemClock.elapsedRealtime() > deadline) {
                        throw new IOException("Release response too large or slow");
                    }
                    bytes.write(buffer, 0, count);
                }
                return validatedTag(new org.json.JSONObject(bytes.toString("UTF-8")));
            }
        } finally {
            connection.disconnect();
        }
    }

    private void checkUpdates(boolean manual) {
        if (manual) manualUpdateRequested = true;
        if (checkingUpdate) return;
        android.content.SharedPreferences prefs = getSharedPreferences("miau-update", MODE_PRIVATE);
        long now = System.currentTimeMillis();
        long previous = prefs.getLong("last_check", 0);
        if (!manual && previous <= now && now - previous < UPDATE_TTL_MS) return;
        prefs.edit().putLong("last_check", now).apply();
        checkingUpdate = true;
        if (manual) android.widget.Toast.makeText(this, "Verificando atualizações…", android.widget.Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            String tag = null;
            int[] installed = null;
            try {
                installed = stableVersion(getPackageManager().getPackageInfo(getPackageName(), 0).versionName);
                if (installed != null) tag = fetchLatestTag();
            } catch (Exception ignored) {
                // No network is required to play; explicit checks get a local fallback.
            }
            final String found = tag;
            final boolean newer = found != null && compareVersion(stableVersion(found.substring(1)), installed) > 0;
            runOnUiThread(() -> {
                checkingUpdate = false;
                boolean showResult = manualUpdateRequested;
                manualUpdateRequested = false;
                if (!foreground || isFinishing() || isDestroyed()) return;
                if (showResult) {
                    if (!newer) {
                        android.widget.Toast.makeText(this, found != null ? "Você já está com a versão mais recente."
                                : "Não foi possível verificar agora. Tente de novo quando estiver online.",
                                android.widget.Toast.LENGTH_LONG).show();
                        return;
                    }
                    prefs.edit().putString("notified_tag", found).apply();
                    new android.app.AlertDialog.Builder(this).setTitle("Atualização disponível")
                            .setMessage("Miau Paciência " + found.substring(1) + " está no GitHub.")
                            .setNegativeButton("Agora não", null)
                            .setPositiveButton("Baixar", (dialog, which) -> openApk(found)).show();
                } else if (newer && !found.equals(prefs.getString("notified_tag", ""))) {
                    prefs.edit().putString("notified_tag", found).apply();
                    android.widget.Toast.makeText(this, "Nova versão do Miau Paciência. Veja Atualizar em Ajustes.",
                            android.widget.Toast.LENGTH_LONG).show();
                }
            });
        }, "miau-update-check").start();
    }

    private void openApk(String tag) {
        String url = RELEASES + "/download/" + tag + "/Miau-Paciencia-" + tag + ".apk";
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException ignored) {
            android.widget.Toast.makeText(this, "Não encontrei um navegador para abrir o GitHub.",
                    android.widget.Toast.LENGTH_LONG).show();
        }
    }

    private void syncGestureInsets() {
        if (game != null) game.evaluateJavascript("if(window.setMiauGestureSideInsets)window.setMiauGestureSideInsets("+gestureLeft+","+gestureRight+","+gestureProtection+")", null);
    }
    // The bundled game can only toggle this activity's navigation protection.
    public final class GameGestures {
        @JavascriptInterface public void setPlaying(boolean active) {
            runOnUiThread(() -> {
                if (game == null || !GAME.equals(game.getUrl()) || isDestroyed()) return;
                boolean next = active && foreground;
                if (playing != next) {
                    playing = next;
                    applyGameSystemBars();
                }
            });
        }
    }

    private void updateGestureExclusions() {
        if (Build.VERSION.SDK_INT < 29 || game == null) return;
        java.util.ArrayList<Rect> exclusions = new java.util.ArrayList<>(2);
        int width = game.getWidth(), height = game.getHeight();
        if (gestureProtection && width > 0 && height > 0) {
            if (gestureLeft > 0) exclusions.add(new Rect(0, 0, Math.min(gestureLeft, width), height));
            if (gestureRight > 0) exclusions.add(new Rect(Math.max(0, width - gestureRight), 0, width, height));
        }
        game.setSystemGestureExclusionRects(exclusions);
    }

    @SuppressWarnings("deprecation")
    private void applyGameSystemBars() {
        final boolean landscape = getResources().getConfiguration().orientation
                == Configuration.ORIENTATION_LANDSCAPE;
        final View decor = getWindow().getDecorView();
        // A three-button device has no lateral system gesture insets. Leave its
        // portrait navigation unchanged. Immersive navigation allows Android to
        // honor the exclusions beyond the normal 200 dp per edge during play.
        gestureProtection = Build.VERSION.SDK_INT >= 29 && playing && foreground
                && hasWindowFocus() && (gestureLeft > 0 || gestureRight > 0);
        updateGestureExclusions();
        syncGestureInsets();
        if (Build.VERSION.SDK_INT >= 30) {
            final WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                if (landscape || gestureProtection) {
                    controller.setSystemBarsBehavior(
                            WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                    if (landscape) controller.hide(WindowInsets.Type.systemBars());
                    else {
                        controller.show(WindowInsets.Type.statusBars());
                        controller.hide(WindowInsets.Type.navigationBars());
                    }
                } else {
                    controller.show(WindowInsets.Type.systemBars());
                    controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_BARS_BY_SWIPE);
                }
                return;
            }
        }
        final int immersiveNavigation = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION;
        final int fullscreen = immersiveNavigation | View.SYSTEM_UI_FLAG_FULLSCREEN;
        final int current = decor.getSystemUiVisibility() & ~fullscreen;
        decor.setSystemUiVisibility(current | (landscape ? fullscreen
                : gestureProtection ? immersiveNavigation : 0));
    }

    @Override public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        applyGameSystemBars();
        if (game != null) game.requestApplyInsets();
    }

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        applyGameSystemBars();
    }

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().setStatusBarColor(Color.rgb(7,60,36));
        getWindow().setNavigationBarColor(Color.rgb(7,60,36));
        loadStockSound();
        game = new WebView(this);
        game.setBackgroundColor(Color.rgb(9,94,50));
        WebSettings cfg=game.getSettings();
        cfg.setJavaScriptEnabled(true);
        cfg.setDomStorageEnabled(true);
        cfg.setAllowFileAccess(false);
        cfg.setAllowContentAccess(false);
        cfg.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        cfg.setJavaScriptCanOpenWindowsAutomatically(false);
        game.addJavascriptInterface(new GameGestures(), "MiauGestures");
        game.addOnLayoutChangeListener((view, l, t, r, b, oldL, oldT, oldR, oldB) -> updateGestureExclusions());
        if (Build.VERSION.SDK_INT >= 29) game.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener(){
            @Override public WindowInsets onApplyWindowInsets(View view, WindowInsets insets) {
            Insets sides = Build.VERSION.SDK_INT >= 30
                    ? insets.getInsetsIgnoringVisibility(WindowInsets.Type.systemGestures())
                    : insets.getSystemGestureInsets();
            // Older Android can report zero while the navigation bar is hidden.
            // Keep the last visible gesture insets for this active session.
            if (Build.VERSION.SDK_INT == 29 && gestureProtection && sides.left == 0 && sides.right == 0) {
                syncGestureInsets();
                return insets;
            }
            boolean changed = gestureLeft != sides.left || gestureRight != sides.right;
            gestureLeft = sides.left;
            gestureRight = sides.right;
            if (changed) applyGameSystemBars();
            else syncGestureInsets();
            return insets;
            }
        });
        game.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                callback.onReceiveValue(null);
                if (!GAME.equals(view.getUrl())) return true;
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                pick.addCategory(Intent.CATEGORY_OPENABLE);
                pick.setType("*/*");
                pick.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"image/png","application/zip","application/x-zip-compressed","application/octet-stream"});
                try { startActivityForResult(pick, PICK_PNG); }
                catch (ActivityNotFoundException ignored) { sendDeckToPage(""); }
                return true;
            }
        });
        game.setWebViewClient(new WebViewClient(){
            @Override public void onPageFinished(WebView view, String url) {
                if (GAME.equals(url)) {
                    syncGestureInsets();
                    view.evaluateJavascript("if(window.syncMiauGameGestures)window.syncMiauGameGestures();document.getElementById('checkAppUpdate').hidden=false", null);
                    checkUpdates(false);
                }
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String destination = request.getUrl().toString();
                if (request.isForMainFrame() && request.hasGesture() && GAME.equals(view.getUrl())
                        && UPDATE_ROUTE.equals(destination)) {
                    checkUpdates(true);
                    return true;
                }
                return !GAME.equals(destination);
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                android.net.Uri uri = request.getUrl();
                if (STOCK_FLIP_ROUTE.equals(uri.toString()) && "POST".equals(request.getMethod()) && !request.isForMainFrame()) {
                    runOnUiThread(() -> {
                        if (view == game && GAME.equals(view.getUrl())) playStockSound();
                    });
                    return new WebResourceResponse("text/plain", "UTF-8", 204, "No Content",
                            java.util.Collections.singletonMap("Cache-Control", "no-store"), null);
                }
                if ("https".equals(uri.getScheme()) && "appassets.androidplatform.net".equals(uri.getHost())) {
                    String path = uri.getPath();
                    String mime = null;
                    if ("/index.html".equals(path)) mime = "text/html";
                    else if ("/cards/retro.png".equals(path)) mime = "image/png";
                    else if ("/vendor/fflate.js".equals(path) || "/vendor/deck-import.js".equals(path)) mime = "text/javascript";
                    else if ("/cards/verso.webp".equals(path)) mime = "image/webp";
                    else if (path != null && path.matches("/cards/(paus|copas|espadas|ouros)/(as|[2-9]|10|J|Q|K)[.]webp")) mime = "image/webp";
                    if (mime != null) {
                        try {
                            return new WebResourceResponse(mime, mime.equals("text/html") ? "UTF-8" : null,
                                    getAssets().open(path.substring(1)));
                        } catch (IOException ignored) {}
                    }
                }
                return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
            }
        });
        setContentView(game);
        applyGameSystemBars();
        game.requestApplyInsets();
        game.loadUrl(GAME);
    }
    private void sendDeckToPage(String base64) {
        runOnUiThread(() -> {
            if (game != null && GAME.equals(game.getUrl())) {
                game.evaluateJavascript("window.beginLocalDeck()", null);
                for (int offset=0; offset<base64.length(); offset+=49152) {
                    String chunk=base64.substring(offset,Math.min(offset+49152,base64.length()));
                    game.evaluateJavascript("window.appendLocalDeck('" + chunk + "')", null);
                }
                game.evaluateJavascript("window.finishLocalDeck()", null);
            }
        });
    }
    @Override protected void onActivityResult(int requestCode, int resultCode, Intent result) {
        super.onActivityResult(requestCode, resultCode, result);
        if (requestCode != PICK_PNG || resultCode != RESULT_OK || result == null) return;
        Uri selected = result.getData();
        if (selected == null || !"content".equals(selected.getScheme())) { sendDeckToPage(""); return; }
        // The system picker grants access to just this URI. WebView file and content access stay disabled.
        new Thread(() -> {
            try (InputStream input = getContentResolver().openInputStream(selected);
                 ByteArrayOutputStream buffer = new ByteArrayOutputStream()) {
                if (input == null) { sendDeckToPage(""); return; }
                byte[] block = new byte[8192];
                for (int count; (count = input.read(block)) != -1; ) {
                    if (buffer.size() + count > MAX_IMPORT) { sendDeckToPage(""); return; }
                    buffer.write(block, 0, count);
                }
                sendDeckToPage(Base64.encodeToString(buffer.toByteArray(), Base64.NO_WRAP));
            } catch (IOException | SecurityException error) { sendDeckToPage(""); }
        }, "miau-import-png").start();
    }
    @Override protected void onResume(){
        super.onResume();
        foreground = true;
        applyGameSystemBars();
        preferSmoothDisplay();
    }
    @SuppressWarnings("deprecation")
    private void preferSmoothDisplay(){
        Display display = getWindowManager().getDefaultDisplay();
        Display.Mode current = display.getMode();
        PowerManager power = getSystemService(PowerManager.class);
        int preferred = 0;
        if (power == null || !power.isPowerSaveMode()) {
            for (Display.Mode mode : display.getSupportedModes()) {
                if (mode.getPhysicalWidth() == current.getPhysicalWidth()
                        && mode.getPhysicalHeight() == current.getPhysicalHeight()
                        && Math.abs(mode.getRefreshRate() - 120f) <= 1f) {
                    preferred = mode.getModeId();
                    break;
                }
            }
        }
        WindowManager.LayoutParams attrs = getWindow().getAttributes();
        if (attrs.preferredDisplayModeId != preferred) {
            attrs.preferredDisplayModeId = preferred;
            getWindow().setAttributes(attrs);
        }
    }
    @Override protected void onPause(){
        foreground = false;
        playing = false;
        applyGameSystemBars();
        stockFlipPending = false;
        if(game!=null) game.evaluateJavascript("if (window.pauseGame) window.pauseGame();", null);
        super.onPause();
    }
    @Override protected void onDestroy(){
        if (stockSounds != null) { stockSounds.release(); stockSounds = null; }
        if(game!=null){game.removeJavascriptInterface("MiauGestures");game.destroy();game=null;}
        super.onDestroy();
    }
}
