package pk.edu.iiu.resulthelper;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.text.InputType;
import android.util.Patterns;
import android.view.inputmethod.EditorInfo;
import android.webkit.CookieManager;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.Toast;

import org.json.JSONObject;

public class BrowserActivity extends Activity {
    private static final String HOME = "https://cms.iiu.edu.pk";
    private static final String FACULTY = "https://faculty.iiu.edu.pk/";
    private static final String CMS = "https://cms.iiu.edu.pk/web";
    private static final String SEARCH = "https://www.google.com/search?q=";
    // lays the page out at a computer's width; the browser still identifies itself as before
    private static final String WIDE = "(function(){var m=document.querySelector('meta[name=viewport]');"
            + "if(!m){m=document.createElement('meta');m.name='viewport';document.head.appendChild(m);}"
            + "m.setAttribute('content','width=1280');})();";
    private WebView web;
    private boolean desktop;
    private ValueCallback<Uri[]> pending;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setFitsSystemWindows(true);

        EditText bar = new EditText(this);
        bar.setSingleLine();
        bar.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        bar.setImeOptions(EditorInfo.IME_ACTION_GO);
        bar.setSelectAllOnFocus(true);
        bar.setHint("Search or enter address");
        ProgressBar progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        web = new WebView(this);
        LinearLayout buttons = new LinearLayout(this);
        addButton(buttons, "Back", () -> { if (web.canGoBack()) web.goBack(); });
        addButton(buttons, "Next", () -> { if (web.canGoForward()) web.goForward(); });
        addButton(buttons, "Reload", () -> web.reload());
        addButton(buttons, "Home", () -> web.loadUrl(HOME));
        desktop = getPreferences(MODE_PRIVATE).getBoolean("desktop", false);
        Button view = addButton(buttons, desktop ? "Mobile view" : "Desktop view", () -> { });
        view.setOnClickListener(v -> {
            desktop = !desktop;
            getPreferences(MODE_PRIVATE).edit().putBoolean("desktop", desktop).apply();
            view.setText(desktop ? "Mobile view" : "Desktop view");
            applyView();
            web.reload();
        });
        // switch row stays at the top, apart from the browser's own buttons
        LinearLayout switcher = new LinearLayout(this);
        addButton(switcher, "Bot", () -> toBot());
        addButton(switcher, "Add Qs", () -> Bot.addQuestions(this, web));
        addButton(switcher, "CMS Auto", () -> Bot.cms(this, web));
        addButton(switcher, "Capture", () -> Capture.save(this, web));

        LinearLayout sites = new LinearLayout(this);
        addButton(sites, "Faculty", () -> web.loadUrl(FACULTY));
        addButton(sites, "CMS", () -> web.loadUrl(CMS));

        root.addView(switcher);
        root.addView(sites);
        root.addView(bar);
        root.addView(progress);
        root.addView(web, new LinearLayout.LayoutParams(-1, 0, 1));
        root.addView(buttons);
        setContentView(root);

        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setBuiltInZoomControls(true);
        web.getSettings().setDisplayZoomControls(false);
        applyView();
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                String scheme = url.getScheme();
                if ("https".equals(scheme)) return false;
                if ("http".equals(scheme)) view.loadUrl(url.buildUpon().scheme("https").build().toString());
                if ("mailto".equals(scheme) || "tel".equals(scheme)) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, url)); }
                    catch (Exception e) { toast("Cannot open this link"); }
                }
                return true;
            }
            @Override
            public void onPageFinished(WebView view, String url) {
                CookieManager.getInstance().flush();
                if (desktop) view.evaluateJavascript(WIDE, null);
                Bot.resume(BrowserActivity.this, view, url);
            }
            @Override
            public void doUpdateVisitedHistory(WebView view, String url, boolean reload) {
                bar.setText(url);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int value) {
                progress.setProgress(value);
            }
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pending != null) pending.onReceiveValue(null);
                pending = callback;
                try {
                    startActivityForResult(params.createIntent(), 1);
                } catch (Exception e) {
                    pending = null;
                    return false;
                }
                return true;
            }
        });
        web.setDownloadListener((url, agent, disposition, mime, length) -> {
            boolean cms = Portal.isCms(web.getUrl());
            // lets a waiting CMS Auto read the template it asked for
            if (cms) web.evaluateJavascript("window.__rafiDownload&&window.__rafiDownload(" + JSONObject.quote(url) + ")", null);
            if (!url.startsWith("https://")) {
                if (!(cms && url.startsWith("blob:"))) toast("This download type is not supported");
                return;
            }
            String file = URLUtil.guessFileName(url, disposition, mime);
            DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
            String cookie = CookieManager.getInstance().getCookie(url);
            if (cookie != null) req.addRequestHeader("Cookie", cookie);
            req.addRequestHeader("User-Agent", agent);
            req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, file);
            ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(req);
            toast("Downloading " + file);
        });
        bar.setOnEditorActionListener((v, action, event) -> {
            String text = bar.getText().toString().trim();
            if (text.startsWith("https://") || text.startsWith("http://")) text = text.replaceFirst("^http://", "https://");
            else if (Patterns.WEB_URL.matcher(text).matches()) text = "https://" + text;
            else text = SEARCH + Uri.encode(text);
            web.loadUrl(text);
            web.requestFocus();
            return true;
        });
        web.loadUrl(HOME);
    }

    private void toBot() {
        startActivity(new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT));
    }

    private void applyView() {
        web.getSettings().setUseWideViewPort(desktop);
        web.getSettings().setLoadWithOverviewMode(desktop);
    }

    private Button addButton(LinearLayout row, String label, Runnable action) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setOnClickListener(v -> action.run());
        row.addView(b, new LinearLayout.LayoutParams(0, -2, 1));
        return b;
    }

    private void toast(String text) {
        Toast.makeText(this, text, Toast.LENGTH_LONG).show();
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request == 1 && pending != null) {
            pending.onReceiveValue(Picked.copy(this, result, data));
            pending = null;
        }
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else toBot();
    }
}
