package app.clarals.miaupaciencia.testemenu;
import android.app.Activity;
import android.os.Bundle;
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
        game.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !GAME.equals(request.getUrl().toString());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if(GAME.equals(request.getUrl().toString())){
                    try { return new WebResourceResponse("text/html","UTF-8",getAssets().open("index.html")); }
                    catch(IOException ignored) {}
                }
                return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
            }
        });
        setContentView(game);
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
