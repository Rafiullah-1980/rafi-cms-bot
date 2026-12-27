package pk.edu.iiu.resulthelper;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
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
    private static final int PICK_FILE = 1;
    private WebView tools;
    private ValueCallback<Uri[]> pending;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (state == null) Picked.clear(this);
        // the portal stops working if the phone sleeps while questions are being added
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setFitsSystemWindows(true);
        LinearLayout tabs = new LinearLayout(this);
        tools = new WebView(this);
        addButton(tabs, "Browser", () -> startActivity(new Intent(this, BrowserActivity.class).addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)));
        root.addView(tabs);
        WebSettings s = tools.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        tools.setWebChromeClient(chooser());
        root.addView(tools, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        setContentView(root);

        // Only the page packaged inside the app can save files.
        tools.addJavascriptInterface(new Saver(), "App");
        tools.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }
        });
        tools.loadUrl("file:///android_asset/tools.html");
    }

    private void addButton(LinearLayout row, String label, Runnable action) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setOnClickListener(v -> action.run());
        row.addView(b, new LinearLayout.LayoutParams(0, -2, 1));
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
            pending.onReceiveValue(Picked.copy(this, result, data));
            pending = null;
        }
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
        public void storePlan(String json) {
            Bot.store(MainActivity.this, json);
        }

        @JavascriptInterface
        public void storeMarks(String csv) {
            Bot.storeMarks(MainActivity.this, csv);
        }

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
