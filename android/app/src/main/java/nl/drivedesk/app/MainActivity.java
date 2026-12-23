package nl.drivedesk.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.text.InputType;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.Toast;

/**
 * DriveDesk on Android: a full-screen browser locked to the school's DriveDesk
 * server. Each app (student, instructor, school) opens its own start page.
 *
 * The server address comes from the build (BuildConfig.DEFAULT_SERVER_URL); if the
 * build has none, the app asks for it once and remembers it. Links to other sites
 * (maps, CBR, Stripe dashboard, phone, e-mail) open in the phone's own apps.
 */
public class MainActivity extends Activity {
    private static final String PREFS = "drivedesk";
    private static final String KEY_SERVER = "server_url";
    private static final int FILE_CHOOSER = 1;
    private static final int ASK_NOTIFICATIONS = 2;
    private static final String KEY_ASKED_NOTIFICATIONS = "asked_notifications";
    /** Page to open, from a tapped push notification. */
    static final String EXTRA_PATH = "path";

    private WebView web;
    private View offline;
    private View progress;
    private ValueCallback<Uri[]> pendingFiles;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);
        web = findViewById(R.id.web);
        offline = findViewById(R.id.offline);
        progress = findViewById(R.id.progress);
        findViewById(R.id.retry).setOnClickListener(v -> reload());
        findViewById(R.id.change_server).setOnClickListener(v -> askServer(true));

        configureWebView();

        if (savedInstanceState != null) {
            web.restoreState(savedInstanceState);
        } else if (serverUrl().isEmpty()) {
            askServer(false);
        } else {
            web.loadUrl(serverUrl() + startPath(getIntent()));
        }
    }

    /** A tapped notification opens its own page (only paths on our server). */
    private static String startPath(Intent intent) {
        String p = intent != null ? intent.getStringExtra(EXTRA_PATH) : null;
        return p != null && p.startsWith("/") && !p.startsWith("//") ? p : BuildConfig.START_PATH;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent.getStringExtra(EXTRA_PATH) != null && !serverUrl().isEmpty()) web.loadUrl(serverUrl() + startPath(intent));
    }

    /** After sign-in: ask once for notifications (Android 13+), then register this phone. */
    private void afterSignedInPage(String url) {
        if (!Push.configured()) return;
        Uri u = Uri.parse(url);
        String path = u.getPath() == null ? "" : u.getPath();
        if (!isOwnServer(u) || path.startsWith("/login") || path.startsWith("/activate") || path.startsWith("/reset")
                || path.startsWith("/forgot") || path.startsWith("/privacy") || path.startsWith("/account-deletion") || path.equals("/")) return;
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        if (android.os.Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            if (prefs.getBoolean(KEY_ASKED_NOTIFICATIONS, false)) return;
            prefs.edit().putBoolean(KEY_ASKED_NOTIFICATIONS, true).apply();
            requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, ASK_NOTIFICATIONS);
            return;
        }
        Push.register(web, serverUrl());
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == ASK_NOTIFICATIONS && results.length > 0 && results[0] == android.content.pm.PackageManager.PERMISSION_GRANTED) {
            Push.register(web, serverUrl());
        }
    }

    private void configureWebView() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportMultipleWindows(false); // target="_blank" links come through shouldOverrideUrlLoading
        s.setMediaPlaybackRequiresUserGesture(true);
        // Lets the server tell the Android apps apart from a normal browser.
        s.setUserAgentString(s.getUserAgentString() + " DriveDeskAndroid/" + BuildConfig.VERSION_NAME);

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, false);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (isOwnServer(uri)) return false;
                openOutside(uri);
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                progress.setVisibility(View.VISIBLE);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                progress.setVisibility(View.GONE);
                CookieManager.getInstance().flush();
                afterSignedInPage(url);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    progress.setVisibility(View.GONE);
                    offline.setVisibility(View.VISIBLE);
                }
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                // File inputs: student import (Excel/CSV), photos, documents.
                if (pendingFiles != null) pendingFiles.onReceiveValue(null);
                pendingFiles = callback;
                try {
                    startActivityForResult(params.createIntent(), FILE_CHOOSER);
                } catch (ActivityNotFoundException e) {
                    pendingFiles = null;
                    Toast.makeText(MainActivity.this, R.string.no_app, Toast.LENGTH_LONG).show();
                    return false;
                }
                return true;
            }
        });

        // Invoice PDFs, bookkeeping ZIP, calendar (.ics): hand to Android's download manager,
        // with the session cookie so signed-in downloads work.
        web.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) -> {
            try {
                Uri uri = Uri.parse(url);
                if (!isOwnServer(uri)) { openOutside(uri); return; }
                String name = URLUtil.guessFileName(url, contentDisposition, mimeType);
                DownloadManager.Request req = new DownloadManager.Request(uri)
                        .setMimeType(mimeType)
                        .addRequestHeader("Cookie", CookieManager.getInstance().getCookie(url))
                        .addRequestHeader("User-Agent", userAgent)
                        .setTitle(name)
                        .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                        .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
                ((DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE)).enqueue(req);
                Toast.makeText(this, R.string.download_started, Toast.LENGTH_SHORT).show();
            } catch (Exception e) {
                Toast.makeText(this, R.string.download_failed, Toast.LENGTH_LONG).show();
            }
        });
    }

    private String serverUrl() {
        String saved = getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_SERVER, null);
        return saved != null ? saved : BuildConfig.DEFAULT_SERVER_URL;
    }

    private boolean isOwnServer(Uri uri) {
        Uri server = Uri.parse(serverUrl());
        String host = uri.getHost();
        return host != null
                && host.equalsIgnoreCase(server.getHost())
                && uri.getPort() == server.getPort()
                && ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme()));
    }

    private void openOutside(Uri uri) {
        try {
            Intent intent = "intent".equals(uri.getScheme())
                    ? Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME)
                    : new Intent(Intent.ACTION_VIEW, uri);
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            intent.setComponent(null);
            intent.setSelector(null);
            startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(this, R.string.no_app, Toast.LENGTH_LONG).show();
        }
    }

    private void reload() {
        offline.setVisibility(View.GONE);
        String current = web.getUrl();
        if (current == null || current.startsWith("about:")) web.loadUrl(serverUrl() + BuildConfig.START_PATH);
        else web.reload();
    }

    /** Asks for the DriveDesk server address. Can be reopened from the "no connection" screen. */
    private void askServer(boolean cancellable) {
        EditText input = new EditText(this);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setHint(R.string.setup_hint);
        input.setText(serverUrl());
        input.setSingleLine(true);
        FrameLayout box = new FrameLayout(this);
        int pad = (int) (20 * getResources().getDisplayMetrics().density);
        box.setPadding(pad, pad / 2, pad, 0);
        box.addView(input, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        AlertDialog.Builder b = new AlertDialog.Builder(this)
                .setTitle(R.string.setup_title)
                .setMessage(R.string.setup_message)
                .setView(box)
                .setCancelable(cancellable)
                .setPositiveButton(R.string.setup_save, null);
        if (cancellable) b.setNegativeButton(R.string.cancel, null);
        AlertDialog dialog = b.create();
        dialog.setOnShowListener(d -> dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            String url = normalise(input.getText().toString());
            if (url == null) {
                input.setError(getString(R.string.setup_invalid));
                return;
            }
            SharedPreferences.Editor e = getSharedPreferences(PREFS, MODE_PRIVATE).edit();
            e.putString(KEY_SERVER, url).apply();
            dialog.dismiss();
            offline.setVisibility(View.GONE);
            web.clearHistory();
            web.loadUrl(url + BuildConfig.START_PATH);
        }));
        dialog.show();
        Log.i("DriveDesk", "server address dialog shown"); // checked by the CI smoke test
    }

    /** "app.school.nl" → "https://app.school.nl"; drops a trailing slash and any path. */
    static String normalise(String raw) {
        String s = raw == null ? "" : raw.trim();
        if (s.isEmpty()) return null;
        if (!s.contains("://")) s = "https://" + s;
        Uri u = Uri.parse(s);
        if (u.getHost() == null || u.getHost().isEmpty()) return null;
        if (!"https".equals(u.getScheme()) && !"http".equals(u.getScheme())) return null;
        return u.getScheme() + "://" + u.getHost() + (u.getPort() != -1 ? ":" + u.getPort() : "");
    }

    @Override
    public void onBackPressed() {
        if (offline.getVisibility() == View.VISIBLE) { offline.setVisibility(View.GONE); }
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER && pendingFiles != null) {
            pendingFiles.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
            pendingFiles = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        web.saveState(outState);
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
        web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }
}
