package app.clarals.miaupaciencia.preview;
import android.app.Activity;
import android.os.Bundle;
import android.os.Build;
import android.graphics.Insets;
import android.view.WindowInsets;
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
    private WebView game;
    private int gestureLeft, gestureRight;
    private void syncGestureInsets() {
        if (game != null) game.evaluateJavascript("if(window.setMiauGestureSideInsets)window.setMiauGestureSideInsets("+gestureLeft+","+gestureRight+")", null);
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
        game.requestApplyInsets();
        game.loadUrl(GAME);
    }
    @Override protected void onResume(){
        super.onResume();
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
