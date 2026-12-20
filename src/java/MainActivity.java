package app.clarals.miaupaciencia;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import android.os.Bundle;
import android.os.Build;
import android.graphics.Insets;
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
    private int gestureLeft, gestureRight;
    private void syncGestureInsets() {
        if (game != null) game.evaluateJavascript("if(window.setMiauGestureSideInsets)window.setMiauGestureSideInsets("+gestureLeft+","+gestureRight+")", null);
    }
    @SuppressWarnings("deprecation")
    private void applyLandscapeSystemBars() {
        final boolean landscape = getResources().getConfiguration().orientation
                == Configuration.ORIENTATION_LANDSCAPE;
        final View decor = getWindow().getDecorView();
        if (Build.VERSION.SDK_INT >= 30) {
            final WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                if (landscape) {
                    controller.setSystemBarsBehavior(
                            WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                    controller.hide(WindowInsets.Type.systemBars());
                } else {
                    controller.show(WindowInsets.Type.systemBars());
                    controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_BARS_BY_SWIPE);
                }
                return;
            }
        }
        final int fullscreen = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION;
        final int current = decor.getSystemUiVisibility();
        decor.setSystemUiVisibility(landscape ? current | fullscreen : current & ~fullscreen);
    }

    @Override public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        applyLandscapeSystemBars();
        if (game != null) game.requestApplyInsets();
    }

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) applyLandscapeSystemBars();
    }

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().setStatusBarColor(Color.rgb(7,60,36));
        getWindow().setNavigationBarColor(Color.rgb(7,60,36));
        game = new WebView(this);
        game.setBackgroundColor(Color.rgb(9,94,50));
        WebSettings cfg=game.getSettings();
        cfg.setJavaScriptEnabled(true);
        cfg.setDomStorageEnabled(true);
        cfg.setAllowFileAccess(false);
        cfg.setAllowContentAccess(false);
        cfg.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        cfg.setJavaScriptCanOpenWindowsAutomatically(false);
        if (Build.VERSION.SDK_INT >= 29) game.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener(){
            @Override public WindowInsets onApplyWindowInsets(View view, WindowInsets insets) {
            Insets sides = Build.VERSION.SDK_INT >= 30
                    ? insets.getInsets(WindowInsets.Type.systemGestures())
                    : insets.getSystemGestureInsets();
            gestureLeft = sides.left;
            gestureRight = sides.right;
            syncGestureInsets();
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
                if (GAME.equals(url)) syncGestureInsets();
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !GAME.equals(request.getUrl().toString());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                android.net.Uri uri = request.getUrl();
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
        applyLandscapeSystemBars();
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
        applyLandscapeSystemBars();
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
        if(game!=null) game.evaluateJavascript("if (window.pauseGame) window.pauseGame();", null);
        super.onPause();
    }
    @Override protected void onDestroy(){
        if(game!=null){game.destroy();game=null;}
        super.onDestroy();
    }
}
