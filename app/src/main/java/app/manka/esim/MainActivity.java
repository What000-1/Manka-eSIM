package app.manka.esim;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.*;
import android.webkit.*;
import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;

/** Only the signed local page can use the bridge. Rate downloads run outside the WebView. */
public final class MainActivity extends Activity {
    private static final String PAGE = "https://appassets.androidplatform.net/index.html";
    private static final int OPEN = 8, CREATE = 9, ALERTS = 10;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private WebView web;
    private ValueCallback<Uri[]> chooseFile;
    private String exportData;
    private int top, bottom, left, right;
    private boolean keyboard, calendar, ready;
    private AlertDialog launchError;
    private final Runnable startupTimeout = () -> {
        if (ready || isFinishing() || isDestroyed() || launchError != null) return;
        launchError = new AlertDialog.Builder(this)
                .setTitle("漫卡未能启动")
                .setMessage("本机界面没有完成加载。可以重新打开，已有卡片会保留。")
                .setPositiveButton("重新打开", (dialog, which) -> recreate())
                .setNegativeButton("退出", (dialog, which) -> finish())
                .setCancelable(false).show();
    };

    @Override public void onCreate(Bundle savedState) {
        super.onCreate(savedState);
        Window window = getWindow();
        if (Build.VERSION.SDK_INT >= 30) window.setDecorFitsSystemWindows(false);
        else window.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        if (Build.VERSION.SDK_INT >= 29) {
            window.setNavigationBarContrastEnforced(false);
            window.setStatusBarContrastEnforced(false);
        }
        calendar = DailyCheck.SHOW_CALENDAR.equals(getIntent().getAction());
        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        WebSettings options = web.getSettings();
        options.setJavaScriptEnabled(true);
        options.setAllowFileAccess(false);
        options.setAllowContentAccess(false);
        options.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        options.setCacheMode(WebSettings.LOAD_NO_CACHE);
        options.setSupportMultipleWindows(false);
        options.setSupportZoom(true);
        options.setBuiltInZoomControls(true);
        options.setDisplayZoomControls(false);
        options.setTextZoom(100);
        if (Build.VERSION.SDK_INT >= 33) options.setAlgorithmicDarkeningAllowed(false);
        web.addJavascriptInterface(new Bridge(), "Wallet");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                return !PAGE.equals(req.getUrl().toString());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest request) {
                if (PAGE.equals(request.getUrl().toString()) && "GET".equals(request.getMethod())) {
                    try { return new WebResourceResponse("text/html", "UTF-8", getAssets().open("index.html")); }
                    catch (IOException ignored) { }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
            }
            @Override public void onPageStarted(WebView v, String url, Bitmap icon) {
                ready = false;
                v.removeCallbacks(startupTimeout);
                v.postDelayed(startupTimeout, 12000);
            }
            @Override public void onPageFinished(WebView v, String url) {
                if (!PAGE.equals(url) || isDestroyed()) return;
                // Loading HTML alone does not prove that the app script ran.
                v.evaluateJavascript("document.documentElement.getAttribute('data-boot')", result -> {
                    if (isDestroyed() || isFinishing()) return;
                    v.removeCallbacks(startupTimeout);
                    ready = "\"ready\"".equals(result);
                    // Only report the bootstrap result. Never log the document or wallet contents.
                    android.util.Log.i("MankaStartup", ready ? "ready" :
                            "\"error\"".equals(result) ? "retry shown" : "script did not start");
                    if (ready || "\"error\"".equals(result)) {
                        if (launchError != null) { launchError.dismiss(); launchError = null; }
                        if (ready) environment();
                    } else {
                        startupTimeout.run();
                    }
                });
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (chooseFile != null) chooseFile.onReceiveValue(null);
                chooseFile = cb;
                try {
                    startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                            .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), OPEN);
                } catch (Exception ex) { chooseFile = null; cb.onReceiveValue(null); }
                return true;
            }
        });
        web.setOnApplyWindowInsetsListener((view, insets) -> {
            float density = getResources().getDisplayMetrics().density;
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                top = Math.round(bars.top / density);
                bottom = Math.round(bars.bottom / density);
                left = Math.round(bars.left / density);
                right = Math.round(bars.right / density);
                keyboard = insets.isVisible(WindowInsets.Type.ime());
                view.setPadding(0, 0, 0, keyboard ? insets.getInsets(WindowInsets.Type.ime()).bottom : 0);
                if (keyboard) bottom = 0;
            } else {
                top = Math.round(insets.getSystemWindowInsetTop() / density);
                left = Math.round(insets.getSystemWindowInsetLeft() / density);
                right = Math.round(insets.getSystemWindowInsetRight() / density);
                int b = insets.getSystemWindowInsetBottom();
                keyboard = b > 100 * density;
                bottom = keyboard ? 0 : Math.round(b / density);
                view.setPadding(0, 0, 0, keyboard ? b : 0);
            }
            environment();
            return insets.consumeSystemWindowInsets();
        });
        setContentView(web);
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::back);
        web.loadUrl(PAGE);
    }

    private void js(String script) {
        if (web != null && ready) web.evaluateJavascript(script, null);
    }
    private void environment() {
        if (!ready) return;
        Configuration c = getResources().getConfiguration();
        boolean dark = (c.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        boolean reduce = !android.animation.ValueAnimator.areAnimatorsEnabled();
        js("window.deviceChanged(" + top + "," + bottom + "," + left + "," + right + "," + keyboard +
                "," + c.fontScale + "," + dark + "," + reduce + "," + calendar + ")");
        calendar = false;
    }
    @Override public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        environment();
    }
    @Override public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        calendar = DailyCheck.SHOW_CALENDAR.equals(intent.getAction());
        environment();
    }
    @Override public void onResume() {
        super.onResume();
        web.onResume();
        environment();
        js("window.refreshWallet()");
    }
    @Override public void onPause() {
        web.onPause();
        super.onPause();
    }
    private void back() {
        if (!ready) { finish(); return; }
        web.evaluateJavascript("window.goBack()", result -> {
            if (!"true".equals(result)) moveTaskToBack(true);
        });
    }
    @Override public void onBackPressed() { back(); }
    @Override public void onDestroy() {
        if (chooseFile != null) chooseFile.onReceiveValue(null);
        web.removeCallbacks(startupTimeout);
        if (launchError != null) launchError.dismiss();
        io.shutdown();
        ready = false;
        web.destroy();
        web = null;
        super.onDestroy();
    }

    private void exported(boolean ok) {
        exportData = null;
        js("if(window.exported) window.exported(" + ok + ")");
    }
    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (uri != null && !"content".equals(uri.getScheme())) uri = null;
        if (code == OPEN && chooseFile != null) {
            chooseFile.onReceiveValue(uri == null ? null : new Uri[]{uri});
            chooseFile = null;
        }
        if (code != CREATE) return;
        if (uri == null || exportData == null) { exported(false); return; }
        final Uri output = uri;
        final String dataToWrite = exportData;
        io.execute(() -> {
            try {
                try (OutputStream stream = getContentResolver().openOutputStream(output, "wt")) {
                    stream.write(dataToWrite.getBytes(StandardCharsets.UTF_8));
                }
                runOnUiThread(() -> exported(true));
            } catch (Exception e) { runOnUiThread(() -> exported(false)); }
        });
    }
    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] status) {
        super.onRequestPermissionsResult(code, permissions, status);
        if (code == ALERTS) js("window.permissionChanged(" + DailyCheck.allowed(this) + ")");
    }

    private final class Bridge {
        private String rateInterval;

        @JavascriptInterface public String load() {
            try {
                JSONObject state = Vault.check(MainActivity.this, true);
                DailyCheck.schedule(MainActivity.this, state);
                rateInterval = state.getJSONObject("prefs").optString("rateInterval", "manual");
                if (!"manual".equals(rateInterval)) RateJob.schedule(MainActivity.this, false);
                return state.toString();
            } catch (Exception ex) { return ""; }
        }
        @JavascriptInterface public long save(String json) {
            try {
                JSONObject state = new JSONObject(json);
                long result = Vault.commit(MainActivity.this, state);
                if (result > 0) {
                    DailyCheck.schedule(MainActivity.this, state);
                    String interval = state.getJSONObject("prefs").optString("rateInterval", "manual");
                    if (!interval.equals(rateInterval)) RateJob.schedule(MainActivity.this, false);
                    rateInterval = interval;
                }
                return result;
            } catch (Exception ex) { return -3; }
        }
        @JavascriptInterface public String rateCache() { return RateJob.cache(MainActivity.this); }
        @JavascriptInterface public void refreshRates(boolean manual) {
            RateJob.request(MainActivity.this, manual, saved -> runOnUiThread(() -> {
                // A fast response can arrive before onPageFinished marks the page ready.
                if (web != null) web.evaluateJavascript("if(window.ratesUpdated) window.ratesUpdated(" + saved + ")", null);
            }));
        }
        @JavascriptInterface public boolean canNotify() { return DailyCheck.allowed(MainActivity.this); }
        @JavascriptInterface public boolean openSite(String address) {
            try {
                Uri uri = Uri.parse(address);
                if (address.length() > 500 || !"https".equalsIgnoreCase(uri.getScheme())
                        || uri.getHost() == null || uri.getUserInfo() != null) return false;
                startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE));
                return true;
            } catch (Exception unavailable) { return false; }
        }
        @JavascriptInterface public void requestAlerts() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                        != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, ALERTS);
                } else {
                    startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                            .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
                }
            });
        }
        @JavascriptInterface public void testAlert() {
            DailyCheck.notify(MainActivity.this, "漫卡 · 测试提醒", "本机已开启号码到期通知。", 2);
        }
        @JavascriptInterface public void exportFile(String encrypted) {
            runOnUiThread(() -> {
                if (exportData != null) return;
                exportData = encrypted;
                try {
                    startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                            .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json")
                            .putExtra(Intent.EXTRA_TITLE, "manka-" + LocalDate.now(Schedule.ZONE) + ".json"), CREATE);
                } catch (Exception e) { exported(false); }
            });
        }
        @JavascriptInterface public void feedback() {
            runOnUiThread(() -> { if (web != null) web.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK); });
        }
        @JavascriptInterface public void copy(String value) {
            runOnUiThread(() -> getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("号码", value)));
        }
        @JavascriptInterface public void theme(boolean dark) {
            runOnUiThread(() -> {
                if (web == null) return;
                getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(dark ? 0xff101c35 : 0xffe6f2ff));
                if (Build.VERSION.SDK_INT >= 30) {
                    int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                    getWindow().getInsetsController().setSystemBarsAppearance(dark ? 0 : mask, mask);
                } else {
                    View decor = getWindow().getDecorView();
                    int mask = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                    int flags = decor.getSystemUiVisibility();
                    decor.setSystemUiVisibility(dark ? flags & ~mask : flags | mask);
                }
            });
        }
    }
}
