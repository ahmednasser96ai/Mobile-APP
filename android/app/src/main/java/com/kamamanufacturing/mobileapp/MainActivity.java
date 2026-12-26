package com.kamamanufacturing.mobileapp;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Parcelable;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

/**
 * 100% Standalone Native Android WebView host for kama Mobile APP.
 * Zero Chrome dependency, zero "Running in Chrome" notification,
 * full camera/file picker, native Excel/CSV/Text sharing, native PDF printing,
 * incoming ACTION_SEND support, edge-to-edge Android 15 insets, and auto-updates.
 */
public class MainActivity extends Activity {

    private static final String APP_HOST = "ahmednasser96ai.github.io";
    private static final String APP_PATH_PREFIX = "/Mobile-APP";
    private static final String APP_URL = "https://" + APP_HOST + APP_PATH_PREFIX + "/";
    private static final String FILE_PROVIDER_AUTHORITY = "com.kamamanufacturing.mobileapp.fileprovider";
    private static final int REQ_FILE_CHOOSER = 1001;
    private static final int MAX_SHARED_BYTES = 20 * 1024 * 1024; // 20 MB safety cap
    private static final int BG_COLOR = Color.parseColor("#0F172A");

    private FrameLayout rootLayout;
    private WebView webView;
    private FrameLayout splashOverlay;
    private LinearLayout errorOverlay;
    private ValueCallback<Uri[]> filePathCallback;
    private Uri pendingCameraUri;
    private boolean pageLoadedOnce = false;
    private boolean hadMainFrameError = false;
    private String pendingSharedName = null;
    private String pendingSharedMime = null;
    private String pendingSharedB64 = null;

    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        window.setStatusBarColor(BG_COLOR);
        window.setNavigationBarColor(BG_COLOR);
        WindowCompat.setDecorFitsSystemWindows(window, false);
        WindowInsetsControllerCompat ctrl = WindowCompat.getInsetsController(window, window.getDecorView());
        if (ctrl != null) {
            ctrl.setAppearanceLightStatusBars(false);
            ctrl.setAppearanceLightNavigationBars(false);
        }

        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(BG_COLOR);
        ViewCompat.setOnApplyWindowInsetsListener(rootLayout, (v, windowInsets) -> {
            Insets bars = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.ime());
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsetsCompat.CONSUMED;
        });

        webView = new WebView(this);
        webView.setBackgroundColor(BG_COLOR);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowContentAccess(true);
        settings.setAllowFileAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setSupportMultipleWindows(false);

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, false);

        webView.addJavascriptInterface(new KamaBridge(), "KamaNative");
        webView.setWebViewClient(new AppWebViewClient());
        webView.setWebChromeClient(new AppWebChromeClient());
        webView.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) -> {
            if (url != null && (url.startsWith("https://") || url.startsWith("http://"))) {
                openExternalUrl(Uri.parse(url));
            }
        });

        splashOverlay = buildSplashOverlay();
        errorOverlay = buildErrorOverlay();

        rootLayout.addView(webView);
        rootLayout.addView(errorOverlay);
        rootLayout.addView(splashOverlay);
        setContentView(rootLayout);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                    this::handleBackAction
            );
        }

        String startUrl = extractSafeAppUrl(getIntent());
        handleIncomingShare(getIntent());
        webView.loadUrl(startUrl != null ? startUrl : APP_URL);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String url = extractSafeAppUrl(intent);
        if (url != null) {
            webView.loadUrl(url);
        }
        handleIncomingShare(intent);
    }

    private String extractSafeAppUrl(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return null;
        Uri data = intent.getData();
        if (data == null) return null;
        String scheme = data.getScheme();
        String host = data.getHost();
        String path = data.getPath();
        if ("https".equalsIgnoreCase(scheme)
                && APP_HOST.equalsIgnoreCase(host)
                && path != null
                && path.startsWith(APP_PATH_PREFIX)) {
            return data.toString();
        }
        return null;
    }

    private FrameLayout buildSplashOverlay() {
        FrameLayout box = new FrameLayout(this);
        box.setBackgroundColor(BG_COLOR);
        box.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        LinearLayout center = new LinearLayout(this);
        center.setOrientation(LinearLayout.VERTICAL);
        center.setGravity(Gravity.CENTER_HORIZONTAL);
        FrameLayout.LayoutParams cp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER
        );

        ImageView logo = new ImageView(this);
        int sz = dp(96);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(sz, sz);
        lp.bottomMargin = dp(18);
        logo.setLayoutParams(lp);
        logo.setImageResource(R.drawable.splash);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);

        TextView title = new TextView(this);
        title.setText("kama mobile APP");
        title.setTextColor(Color.WHITE);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        title.setTypeface(null, Typeface.BOLD);

        TextView sub = new TextView(this);
        sub.setText("Construction Sector • Demo");
        sub.setTextColor(Color.parseColor("#94A3B8"));
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        LinearLayout.LayoutParams sp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        sp.topMargin = dp(4);
        sp.bottomMargin = dp(22);
        sub.setLayoutParams(sp);

        ProgressBar pb = new ProgressBar(this);
        pb.setIndeterminate(true);

        center.addView(logo);
        center.addView(title);
        center.addView(sub);
        center.addView(pb);
        box.addView(center, cp);
        return box;
    }

    private LinearLayout buildErrorOverlay() {
        LinearLayout wrap = new LinearLayout(this);
        wrap.setOrientation(LinearLayout.VERTICAL);
        wrap.setGravity(Gravity.CENTER);
        wrap.setBackgroundColor(BG_COLOR);
        wrap.setPadding(dp(28), dp(28), dp(28), dp(28));
        wrap.setVisibility(View.GONE);
        wrap.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        TextView msgAr = new TextView(this);
        msgAr.setText("لا يوجد اتصال بالإنترنت حالياً");
        msgAr.setTextColor(Color.WHITE);
        msgAr.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        msgAr.setTypeface(null, Typeface.BOLD);
        msgAr.setGravity(Gravity.CENTER);

        TextView msgEn = new TextView(this);
        msgEn.setText("Please check your internet connection and try again.");
        msgEn.setTextColor(Color.parseColor("#94A3B8"));
        msgEn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        msgEn.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams mp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        mp.topMargin = dp(8);
        mp.bottomMargin = dp(22);
        msgEn.setLayoutParams(mp);

        Button retry = new Button(this);
        retry.setText("إعادة المحاولة / Retry");
        retry.setTextColor(Color.WHITE);
        GradientDrawable btnBg = new GradientDrawable();
        btnBg.setColor(Color.parseColor("#0284C7"));
        btnBg.setCornerRadius(dp(10));
        retry.setBackground(btnBg);
        retry.setPadding(dp(24), dp(10), dp(24), dp(10));
        retry.setOnClickListener(v -> {
            errorOverlay.setVisibility(View.GONE);
            splashOverlay.setAlpha(1f);
            splashOverlay.setVisibility(View.VISIBLE);
            hadMainFrameError = false;
            webView.loadUrl(APP_URL);
        });

        wrap.addView(msgAr);
        wrap.addView(msgEn);
        wrap.addView(retry);
        return wrap;
    }

    private void hideSplash() {
        if (splashOverlay.getVisibility() != View.VISIBLE) return;
        splashOverlay.animate()
                .alpha(0f)
                .setDuration(220)
                .withEndAction(() -> splashOverlay.setVisibility(View.GONE))
                .start();
    }

    private int dp(int v) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()));
    }

    private void openExternalUrl(Uri uri) {
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, uri);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception ex) {
            Toast.makeText(this, "No app available to open this link.", Toast.LENGTH_SHORT).show();
        }
    }

    private void handleIncomingShare(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        Uri stream = null;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            stream = intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
        } else {
            stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        }
        if (stream == null) return;
        final Uri sharedUri = stream;
        final String fallbackMime = intent.getType() != null ? intent.getType() : "application/octet-stream";

        new Thread(() -> {
            try {
                ContentResolver cr = getContentResolver();
                String name = queryDisplayName(cr, sharedUri);
                String mime = cr.getType(sharedUri);
                if (mime == null || mime.isEmpty()) mime = fallbackMime;
                byte[] bytes = readUriBytesCapped(cr, sharedUri, MAX_SHARED_BYTES);
                if (bytes == null) {
                    runOnUiThread(() -> Toast.makeText(this, "Shared file is too large (max 20 MB).", Toast.LENGTH_LONG).show());
                    return;
                }
                String b64 = Base64.encodeToString(bytes, Base64.NO_WRAP);
                final String finalName = name != null && !name.isEmpty() ? name : "shared_file";
                final String finalMime = mime;
                runOnUiThread(() -> {
                    pendingSharedName = finalName;
                    pendingSharedMime = finalMime;
                    pendingSharedB64 = b64;
                    if (pageLoadedOnce) flushPendingSharedFile();
                });
            } catch (Exception ex) {
                runOnUiThread(() -> Toast.makeText(this, "Could not read shared file.", Toast.LENGTH_SHORT).show());
            }
        }).start();
    }

    private void flushPendingSharedFile() {
        if (pendingSharedB64 == null) return;
        final String nameJs = JSONObject.quote(pendingSharedName);
        final String mimeJs = JSONObject.quote(pendingSharedMime);
        final String b64Js = JSONObject.quote(pendingSharedB64);
        pendingSharedName = null;
        pendingSharedMime = null;
        pendingSharedB64 = null;

        String script = "(function tries(n){"
                + "if(typeof window.__kamaReceiveSharedFile==='function'){"
                + "window.__kamaReceiveSharedFile(" + nameJs + "," + mimeJs + "," + b64Js + ");"
                + "}else if(n>0){setTimeout(function(){tries(n-1);},150);}"
                + "})(40);";
        webView.evaluateJavascript(script, null);
    }

    private String queryDisplayName(ContentResolver cr, Uri uri) {
        try (Cursor c = cr.query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                int idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) return c.getString(idx);
            }
        } catch (Exception ignored) {}
        String last = uri.getLastPathSegment();
        return last != null ? last : "shared_file";
    }

    private byte[] readUriBytesCapped(ContentResolver cr, Uri uri, int maxBytes) throws Exception {
        try (InputStream is = cr.openInputStream(uri);
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            if (is == null) return null;
            byte[] buf = new byte[8192];
            int total = 0;
            int read;
            while ((read = is.read(buf)) != -1) {
                total += read;
                if (total > maxBytes) return null;
                out.write(buf, 0, read);
            }
            return out.toByteArray();
        }
    }

    private void handleBackAction() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            finish();
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        handleBackAction();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_FILE_CHOOSER) return;
        ValueCallback<Uri[]> cb = filePathCallback;
        filePathCallback = null;
        if (cb == null) return;

        if (resultCode != Activity.RESULT_OK) {
            pendingCameraUri = null;
            cb.onReceiveValue(null);
            return;
        }

        Uri[] results = null;
        if (data != null && (data.getData() != null || data.getClipData() != null)) {
            if (data.getClipData() != null) {
                ClipData cd = data.getClipData();
                results = new Uri[cd.getItemCount()];
                for (int i = 0; i < cd.getItemCount(); i++) {
                    results[i] = cd.getItemAt(i).getUri();
                }
            } else {
                results = new Uri[]{data.getData()};
            }
        } else if (pendingCameraUri != null) {
            results = new Uri[]{pendingCameraUri};
        }
        pendingCameraUri = null;
        cb.onReceiveValue(results);
    }

    private File createTempShareFile(String rawName) {
        File dir = new File(getCacheDir(), "shared_files");
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        String clean = new File(rawName == null ? "export.bin" : rawName).getName();
        clean = clean.replaceAll("[^a-zA-Z0-9._\\-]", "_");
        if (clean.isEmpty() || clean.equals(".") || clean.equals("..")) {
            clean = "export.bin";
        }
        return new File(dir, clean);
    }

    private class AppWebViewClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (uri == null) return false;
            String scheme = uri.getScheme();
            if ("https".equalsIgnoreCase(scheme) && APP_HOST.equalsIgnoreCase(uri.getHost())) {
                String path = uri.getPath();
                if (path != null && path.startsWith(APP_PATH_PREFIX)) {
                    return false; // stay inside app WebView
                }
            }
            if ("about".equalsIgnoreCase(scheme) || "blob".equalsIgnoreCase(scheme) || "data".equalsIgnoreCase(scheme)) {
                return false;
            }
            openExternalUrl(uri);
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            super.onPageStarted(view, url, favicon);
            hadMainFrameError = false;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            if (!hadMainFrameError) {
                pageLoadedOnce = true;
                errorOverlay.setVisibility(View.GONE);
                hideSplash();
                flushPendingSharedFile();
            }
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            super.onReceivedError(view, request, error);
            if (request != null && request.isForMainFrame()) {
                hadMainFrameError = true;
                if (!pageLoadedOnce) {
                    splashOverlay.setVisibility(View.GONE);
                    errorOverlay.setVisibility(View.VISIBLE);
                }
            }
        }
    }

    private class AppWebChromeClient extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(null);
            }
            filePathCallback = callback;
            pendingCameraUri = null;

            String[] acceptTypes = params != null ? params.getAcceptTypes() : new String[0];
            boolean wantsImage = false;
            boolean wantsOnlyImage = true;
            for (String t : acceptTypes) {
                if (t == null || t.trim().isEmpty()) {
                    wantsOnlyImage = false;
                    continue;
                }
                String low = t.toLowerCase();
                if (low.startsWith("image/") || low.contains(".png") || low.contains(".jpg") || low.contains(".jpeg")) {
                    wantsImage = true;
                } else {
                    wantsOnlyImage = false;
                }
            }

            boolean captureDirect = params != null && params.isCaptureEnabled();
            Intent cameraIntent = null;
            if (wantsImage || captureDirect) {
                try {
                    File photoFile = createTempShareFile("camera_" + System.currentTimeMillis() + ".jpg");
                    pendingCameraUri = FileProvider.getUriForFile(MainActivity.this, FILE_PROVIDER_AUTHORITY, photoFile);
                    cameraIntent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                    cameraIntent.putExtra(MediaStore.EXTRA_OUTPUT, pendingCameraUri);
                    cameraIntent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                } catch (Exception ex) {
                    cameraIntent = null;
                    pendingCameraUri = null;
                }
            }

            try {
                if (captureDirect && cameraIntent != null) {
                    startActivityForResult(cameraIntent, REQ_FILE_CHOOSER);
                    return true;
                }

                Intent pickIntent = new Intent(Intent.ACTION_GET_CONTENT);
                pickIntent.addCategory(Intent.CATEGORY_OPENABLE);
                if (wantsOnlyImage && wantsImage) {
                    pickIntent.setType("image/*");
                } else {
                    pickIntent.setType("*/*");
                    pickIntent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{
                            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                            "application/vnd.ms-excel",
                            "text/csv",
                            "text/comma-separated-values",
                            "application/pdf",
                            "image/*"
                    });
                }

                Intent chooser = Intent.createChooser(pickIntent, "Choose File");
                if (cameraIntent != null) {
                    List<Parcelable> extras = new ArrayList<>();
                    extras.add(cameraIntent);
                    chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, extras.toArray(new Parcelable[0]));
                }
                startActivityForResult(chooser, REQ_FILE_CHOOSER);
                return true;
            } catch (Exception ex) {
                filePathCallback = null;
                pendingCameraUri = null;
                Toast.makeText(MainActivity.this, "Cannot open file picker.", Toast.LENGTH_SHORT).show();
                return false;
            }
        }

        @Override
        public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
            new AlertDialog.Builder(MainActivity.this)
                    .setMessage(message)
                    .setPositiveButton("OK", (d, w) -> result.confirm())
                    .setOnCancelListener(d -> result.cancel())
                    .show();
            return true;
        }

        @Override
        public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
            new AlertDialog.Builder(MainActivity.this)
                    .setMessage(message)
                    .setPositiveButton("OK", (d, w) -> result.confirm())
                    .setNegativeButton("Cancel", (d, w) -> result.cancel())
                    .setOnCancelListener(d -> result.cancel())
                    .show();
            return true;
        }
    }

    private class KamaBridge {
        @JavascriptInterface
        public boolean isNativeApp() {
            return true;
        }

        @JavascriptInterface
        public void shareBase64File(String base64, String fileName, String mimeType, String title) {
            if (base64 == null || base64.isEmpty()) return;
            new Thread(() -> {
                try {
                    byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                    if (bytes.length > MAX_SHARED_BYTES) {
                        runOnUiThread(() -> Toast.makeText(MainActivity.this, "File too large to share.", Toast.LENGTH_SHORT).show());
                        return;
                    }
                    File out = createTempShareFile(fileName);
                    try (FileOutputStream fos = new FileOutputStream(out)) {
                        fos.write(bytes);
                    }
                    Uri uri = FileProvider.getUriForFile(MainActivity.this, FILE_PROVIDER_AUTHORITY, out);
                    String safeMime = (mimeType != null && !mimeType.isEmpty()) ? mimeType : "application/octet-stream";
                    runOnUiThread(() -> {
                        Intent send = new Intent(Intent.ACTION_SEND);
                        send.setType(safeMime);
                        send.putExtra(Intent.EXTRA_STREAM, uri);
                        send.putExtra(Intent.EXTRA_SUBJECT, title != null ? title : out.getName());
                        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivity(Intent.createChooser(send, title != null ? title : "Share File"));
                    });
                } catch (Exception ex) {
                    runOnUiThread(() -> Toast.makeText(MainActivity.this, "Share failed.", Toast.LENGTH_SHORT).show());
                }
            }).start();
        }

        @JavascriptInterface
        public void shareText(String text, String title) {
            if (text == null) return;
            runOnUiThread(() -> {
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("text/plain");
                send.putExtra(Intent.EXTRA_TEXT, text);
                if (title != null && !title.isEmpty()) {
                    send.putExtra(Intent.EXTRA_SUBJECT, title);
                }
                startActivity(Intent.createChooser(send, title != null ? title : "Share"));
            });
        }

        @JavascriptInterface
        public void printPage() {
            runOnUiThread(() -> {
                try {
                    PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                    if (pm == null) {
                        Toast.makeText(MainActivity.this, "Print service unavailable.", Toast.LENGTH_SHORT).show();
                        return;
                    }
                    PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter("KAMA_Technical_Submittal");
                    pm.print("KAMA_Technical_Submittal", adapter, new PrintAttributes.Builder().build());
                } catch (Exception ex) {
                    Toast.makeText(MainActivity.this, "Could not start print dialog.", Toast.LENGTH_SHORT).show();
                }
            });
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
