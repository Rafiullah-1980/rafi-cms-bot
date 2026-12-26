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
import android.view.WindowManager;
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

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Scanner;

public class MainActivity extends Activity {
    private static final String FACULTY = "faculty.iiu.edu.pk";
    private static final String START = "https://" + FACULTY + "/portal/Faculty/services/class-planning";
    private static final int PICK_FILE = 1;
    private WebView portal, tools;
    private ValueCallback<Uri[]> pending;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        // the portal stops working if the phone sleeps while questions are being added
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setFitsSystemWindows(true);
        LinearLayout tabs = new LinearLayout(this);
        portal = new WebView(this);
        tools = new WebView(this);
        addButton(tabs, "Portal", () -> {
            // a second tap returns to the class planning page
            if (portal.getVisibility() == View.VISIBLE) portal.loadUrl(START);
            show(portal);
        });
        addButton(tabs, "My Excel", () -> show(tools));
        addButton(tabs, "Add questions", this::addQuestions);
        addButton(tabs, "Browser", () -> startActivity(new Intent(this, BrowserActivity.class).addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)));
        root.addView(tabs);
        for (WebView web : new WebView[]{portal, tools}) {
            WebSettings s = web.getSettings();
            s.setJavaScriptEnabled(true);
            s.setDomStorageEnabled(true);
            web.setWebChromeClient(chooser());
            root.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        }
        setContentView(root);

        // The portal page gets no bridge into the app. You type your password on the university's own page.
        WebSettings s = portal.getSettings();
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(portal, true);
        portal.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (isUniversity(url)) return false;
                if (request.isForMainFrame()) toast("Blocked a page outside the university: " + url.getHost());
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                CookieManager.getInstance().flush();
            }
        });
        portal.setDownloadListener((url, agent, disposition, mime, length) -> {
            if (!isUniversity(Uri.parse(url))) {
                toast("This download type is not supported yet. Please report it.");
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

        // Only the page packaged inside the app can save files.
        tools.addJavascriptInterface(new Saver(), "App");
        tools.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }
        });
        tools.loadUrl("file:///android_asset/tools.html");
        portal.loadUrl(START);
        show(portal);
    }

    private static boolean isUniversity(Uri url) {
        String host = url.getHost();
        return "https".equals(url.getScheme()) && host != null && (host.equals("iiu.edu.pk") || host.endsWith(".iiu.edu.pk"));
    }

    private void addButton(LinearLayout row, String label, Runnable action) {
        Button b = new Button(this);
        b.setText(label);
        b.setOnClickListener(v -> action.run());
        row.addView(b, new LinearLayout.LayoutParams(0, -2, 1));
    }

    private void show(WebView target) {
        portal.setVisibility(target == portal ? View.VISIBLE : View.GONE);
        tools.setVisibility(target == tools ? View.VISIBLE : View.GONE);
    }

    private boolean onFaculty() {
        String url = portal.getUrl();
        return url != null && url.startsWith("https://" + FACULTY + "/");
    }

    private void addQuestions() {
        tools.evaluateJavascript("currentPlan()", result -> {
            try {
                JSONObject r = new JSONObject(result);
                if (r.has("error")) {
                    toast(r.getString("error"));
                    show(tools);
                    return;
                }
                show(portal);
                if (!onFaculty()) {
                    toast("Log in and open the Add questions page first");
                    return;
                }
                try (Scanner scanner = new Scanner(getAssets().open("addq.js"), "UTF-8")) {
                    String code = scanner.useDelimiter("\\A").next();
                    portal.evaluateJavascript(code + "\naddq(" + r.getJSONObject("plan") + ");", null);
                }
            } catch (Exception e) {
                toast("Could not start: " + e.getMessage());
            }
        });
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
        if (tools.getVisibility() == View.VISIBLE) show(portal);
        else if (portal.canGoBack()) portal.goBack();
        else moveTaskToBack(true);
    }

    private void toast(String text) {
        Toast.makeText(this, text, Toast.LENGTH_LONG).show();
    }

    private void callGemini(String key, String model, String prompt) {
        int status = 0;
        String body;
        try {
            if (!model.matches("[A-Za-z0-9.\\-]+")) throw new IllegalArgumentException("Check the model name");
            HttpURLConnection c = (HttpURLConnection) new URL(
                    "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent").openConnection();
            c.setConnectTimeout(20000);
            c.setReadTimeout(120000);
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            c.setRequestProperty("x-goog-api-key", key);
            JSONObject part = new JSONObject().put("text", prompt);
            JSONObject request = new JSONObject()
                    .put("contents", new JSONArray().put(new JSONObject().put("parts", new JSONArray().put(part))))
                    .put("generationConfig", new JSONObject().put("responseMimeType", "application/json"));
            try (OutputStream out = c.getOutputStream()) {
                out.write(request.toString().getBytes("UTF-8"));
            }
            status = c.getResponseCode();
            try (Scanner s = new Scanner(status == 200 ? c.getInputStream() : c.getErrorStream(), "UTF-8")) {
                body = s.useDelimiter("\\A").next();
            }
        } catch (Exception e) {
            status = 0;
            body = "Could not reach Gemini: " + e.getMessage();
        }
        String script = "geminiReply(" + JSONObject.quote(body) + "," + status + ")";
        runOnUiThread(() -> tools.evaluateJavascript(script, null));
    }

    private class Saver {
        @JavascriptInterface
        public void openKeyPage() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://aistudio.google.com/apikey")));
                } catch (Exception e) {
                    toast("Cannot open this link");
                }
            });
        }

        @JavascriptInterface
        public void askGemini(String key, String model, String prompt) {
            new Thread(() -> callGemini(key.trim(), model, prompt)).start();
        }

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
