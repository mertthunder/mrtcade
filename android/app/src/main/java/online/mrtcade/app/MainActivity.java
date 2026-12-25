package online.mrtcade.app;

import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.WebViewListener;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private boolean webPageLoaded = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(MrtcadeAndroidPlugin.class);
        super.onCreate(savedInstanceState);

        setVolumeControlStream(AudioManager.STREAM_MUSIC);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView != null && webPageLoaded) {
                    webView.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('mrtcade-android-back'));",
                        null
                    );
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        });

        EdgeToEdge.enable(this);
        configureDisplayCutoutMode();
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().getDecorView().setBackgroundColor(Color.parseColor("#121110"));

        // Single, deterministic Android 8-16 (API 26-37) inset listener:
        // - Portrait: protects top header from status bar/cutout, bottom dock from gesture bar,
        //   and pushes inputs cleanly above the soft keyboard (IME).
        // - Landscape (immersive): keeps HUD & touch gamepad clear of camera cutouts + IME.
        // - Zeroes consumed systemBars/displayCutout/ime insets without returning CONSUMED,
        //   preventing double env(safe-area-inset-*) padding on Chromium WebView 140+.
        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (view, windowInsets) -> {
                boolean isLandscape = getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
                Insets systemBars = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars());
                Insets cutout = windowInsets.getInsets(WindowInsetsCompat.Type.displayCutout());
                Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                boolean imeVisible = windowInsets.isVisible(WindowInsetsCompat.Type.ime());

                int padLeft;
                int padTop;
                int padRight;
                int padBottom;

                if (isLandscape && MrtcadeAndroidPlugin.isImmersiveBarsEnabled()) {
                    padLeft = cutout.left;
                    padTop = 0;
                    padRight = cutout.right;
                    padBottom = imeVisible ? ime.bottom : 0;
                } else {
                    padLeft = Math.max(systemBars.left, cutout.left);
                    padTop = Math.max(systemBars.top, cutout.top);
                    padRight = Math.max(systemBars.right, cutout.right);
                    int baseBottom = Math.max(systemBars.bottom, cutout.bottom);
                    padBottom = imeVisible ? Math.max(baseBottom, ime.bottom) : baseBottom;
                }

                view.setPadding(padLeft, padTop, padRight, padBottom);

                return new WindowInsetsCompat.Builder(windowInsets)
                    .setInsets(
                        WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout(),
                        Insets.NONE
                    )
                    .setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE)
                    .build();
            });
        }

        if (getBridge() != null) {
            getBridge().addWebViewListener(new WebViewListener() {
                @Override
                public void onPageLoaded(WebView webView) {
                    webPageLoaded = true;
                    configureWebView(webView);
                    ensureWebViewFocus();
                    flushPendingDeepLink();
                }
            });
        }

        applySystemBarsForOrientation(getResources().getConfiguration().orientation);
        handleDeepLinkIntent(getIntent());
    }

    private void configureDisplayCutoutMode() {
        WindowManager.LayoutParams lp = getWindow().getAttributes();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
            getWindow().setAttributes(lp);
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
    }

    private void configureWebView(WebView webView) {
        if (webView == null) return;
        boolean isDebuggable = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        WebView.setWebContentsDebuggingEnabled(isDebuggable);
        webView.setBackgroundColor(Color.parseColor("#121110"));
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);
        WebSettings settings = webView.getSettings();
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
    }

    private void ensureWebViewFocus() {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null && !webView.hasFocus()) {
            webView.requestFocus();
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleDeepLinkIntent(intent);
    }

    private void handleDeepLinkIntent(Intent intent) {
        if (intent == null) return;
        Uri data = intent.getData();
        if (data == null) return;

        String scheme = data.getScheme() != null ? data.getScheme().toLowerCase() : "";
        String host = data.getHost() != null ? data.getHost().toLowerCase() : "";
        String path = data.getPath() != null ? data.getPath() : "";

        boolean validCustom = "mrtcade".equals(scheme);
        boolean validHttps = "https".equals(scheme) && ("mrtcade.online".equals(host) || "www.mrtcade.online".equals(host));
        if (!validCustom && !validHttps) return;

        String joinCode = data.getQueryParameter("join");
        String targetView = data.getQueryParameter("view");

        if (validCustom) {
            if ("join".equals(host)) {
                if ((joinCode == null || joinCode.isEmpty()) && path.length() > 1) {
                    joinCode = path.substring(1);
                }
            } else if ("device-sync".equals(host)) {
                targetView = "devices";
            } else if ("remote-play".equals(host)) {
                targetView = "remote";
            } else if ("tournaments".equals(host)) {
                targetView = "tournaments";
            }
        } else if (validHttps) {
            if ((targetView == null || targetView.isEmpty()) && path.startsWith("/play") && (joinCode == null || joinCode.isEmpty())) {
                targetView = "hub";
            }
        }

        String safeJoin = joinCode != null ? joinCode.replaceAll("[^A-Za-z0-9_-]", "") : "";
        if (safeJoin.length() > 32) {
            safeJoin = safeJoin.substring(0, 32);
        }
        String safeView = targetView != null ? targetView.replaceAll("[^a-z-]", "") : "";

        if (safeJoin.isEmpty() && safeView.isEmpty()) return;

        JSObject payload = new JSObject();
        payload.put("url", data.toString());
        payload.put("scheme", scheme);
        payload.put("host", host);
        payload.put("path", path);
        payload.put("joinCode", safeJoin);
        payload.put("view", safeView);

        MrtcadeAndroidPlugin.setPendingDeepLink(payload);
        if (webPageLoaded) {
            flushPendingDeepLink();
        }
    }

    private void flushPendingDeepLink() {
        JSObject pending = MrtcadeAndroidPlugin.peekPendingDeepLink();
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (pending == null || webView == null) return;

        final String jsonLiteral = JSONObject.quote(pending.toString());
        webView.post(() -> {
            String js = "(function(){"
                + "try{"
                + "var d=JSON.parse(" + jsonLiteral + ");"
                + "window.__MRTCADE_PENDING_DEEPLINK__=d;"
                + "var ev=new CustomEvent('mrtcade-deep-link',{detail:d,cancelable:true});"
                + "var notHandled=window.dispatchEvent(ev);"
                + "if(notHandled && d.joinCode){"
                + "var cur=new URLSearchParams(window.location.search).get('join');"
                + "if(cur!==d.joinCode){window.location.search='?join='+encodeURIComponent(d.joinCode);}"
                + "}"
                + "}catch(e){}"
                + "})();";
            webView.evaluateJavascript(js, null);
        });
        MrtcadeAndroidPlugin.notifyDeepLink(pending);
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event != null) {
            int source = event.getSource();
            boolean fromGamepad =
                (source & InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD
                    || (source & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK;
            if (fromGamepad && KeyEvent.isGamepadButton(event.getKeyCode())) {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView != null) {
                    if (!webView.hasFocus()) {
                        webView.requestFocus();
                    }
                    webView.dispatchKeyEvent(event);
                    // Prevent Android PhoneFallbackEventHandler from synthesizing KEYCODE_BACK
                    // when B / Circle is pressed on Bluetooth DualSense / Xbox / USB-C controllers.
                    return true;
                }
            }
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent ev) {
        if (ev != null && (ev.getSource() & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK) {
            ensureWebViewFocus();
        }
        return super.dispatchGenericMotionEvent(ev);
    }

    @Override
    public void onStart() {
        super.onStart();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            configureWebView(this.bridge.getWebView());
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applySystemBarsForOrientation(newConfig.orientation);
        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            ViewCompat.requestApplyInsets(contentView);
        }
    }

    @Override
    public void onPause() {
        MrtcadeAndroidPlugin.onHostPause();
        super.onPause();
    }

    @Override
    public void onResume() {
        super.onResume();
        MrtcadeAndroidPlugin.onHostResume();
        ensureWebViewFocus();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applySystemBarsForOrientation(getResources().getConfiguration().orientation);
            ensureWebViewFocus();
        }
    }

    public void applySystemBarsForOrientation(int orientation) {
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller == null) return;
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);
        controller.setSystemBarsBehavior(
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        );
        if (orientation == Configuration.ORIENTATION_LANDSCAPE && MrtcadeAndroidPlugin.isImmersiveBarsEnabled()) {
            controller.hide(WindowInsetsCompat.Type.systemBars());
        } else {
            controller.show(WindowInsetsCompat.Type.systemBars());
        }
    }
}
