package pk.edu.iiu.resulthelper;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.Toast;

import java.io.OutputStream;

public class MainActivity extends Activity {
    private static final String HOST = "cms.iiu.edu.pk";
    private static final int PICK_FILE = 1;
    private WebView cms, tools;
    private ValueCallback<Uri[]> pending;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setFitsSystemWindows(true);
        LinearLayout tabs = new LinearLayout(this);
        cms = new WebView(this);
        tools = new WebView(this);
        tabs.addView(tab("CMS", cms), new LinearLayout.LayoutParams(0, -2, 1));
        tabs.addView(tab("Fill marks", tools), new LinearLayout.LayoutParams(0, -2, 1));
        root.addView(tabs);
        for (WebView web : new WebView[]{cms, tools}) {
            WebSettings s = web.getSettings();
            s.setJavaScriptEnabled(true);
            s.setDomStorageEnabled(true);
            web.setWebChromeClient(chooser());
            root.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        }
        setContentView(root);

        // The CMS page gets no bridge into the app and nothing is injected into it.
        WebSettings s = cms.getSettings();
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setUserAgentString("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36");
        cms.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if ("https".equals(url.getScheme()) && HOST.equals(url.getHost())) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url));
                } catch (Exception e) {
                    toast("Cannot open this link");
                }
                return true;
            }
        });
        cms.setDownloadListener((url, agent, disposition, mime, length) -> {
            if (!url.startsWith("https://" + HOST + "/")) {
                toast("This download type is not supported yet");
                return;
            }
            String file = URLUtil.guessFileName(url, disposition, mime);
            DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
            req.addRequestHeader("Cookie", CookieManager.getInstance().getCookie(url));
            req.addRequestHeader("User-Agent", agent);
            req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, file);
            ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(req);
            toast("Downloading " + file);
        });

        // Only the page packaged inside the app can save files.
        tools.addJavascriptInterface(new Saver(), "App");
        tools.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }
        });
        tools.loadUrl("file:///android_asset/tools.html");
        cms.loadUrl("https://" + HOST + "/web");
        show(cms);
    }

    private Button tab(String label, WebView target) {
        Button b = new Button(this);
        b.setText(label);
        b.setOnClickListener(v -> show(target));
        return b;
    }

    private void show(WebView target) {
        cms.setVisibility(target == cms ? View.VISIBLE : View.GONE);
        tools.setVisibility(target == tools ? View.VISIBLE : View.GONE);
    }

    private WebChromeClient chooser() {
        return new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pending != null) pending.onReceiveValue(null);
                pending = callback;
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                try {
                    startActivityForResult(intent, PICK_FILE);
                } catch (Exception e) {
                    pending = null;
                    return false;
                }
                return true;
            }
        };
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request == PICK_FILE && pending != null) {
            pending.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            pending = null;
        }
    }

    @Override
    public void onBackPressed() {
        if (tools.getVisibility() == View.VISIBLE) show(cms);
        else if (cms.canGoBack()) cms.goBack();
        else super.onBackPressed();
    }

    private void toast(String text) {
        Toast.makeText(this, text, Toast.LENGTH_LONG).show();
    }

    private class Saver {
        @JavascriptInterface
        public void save(String name, String base64, String mime) {
            String message;
            try {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                    out.write(Base64.decode(base64, Base64.DEFAULT));
                }
                message = "Saved to Downloads: " + name;
            } catch (Exception e) {
                message = "Could not save: " + e.getMessage();
            }
            String text = message;
            runOnUiThread(() -> toast(text));
        }
    }
}
