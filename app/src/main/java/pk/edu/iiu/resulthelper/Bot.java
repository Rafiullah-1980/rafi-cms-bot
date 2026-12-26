package pk.edu.iiu.resulthelper;

import android.app.Activity;
import android.content.Context;
import android.webkit.WebView;
import android.widget.Toast;

import org.json.JSONObject;

import java.util.Scanner;

/** Runs the question script on whichever screen (Portal tab or Browser) has the portal open. */
final class Bot {
    static void store(Context context, String json) {
        context.getSharedPreferences("bot", Context.MODE_PRIVATE).edit().putString("plan", json).apply();
    }

    static void addQuestions(Activity activity, WebView web) {
        String url = web.getUrl();
        if (url == null || !url.startsWith("https://faculty.iiu.edu.pk/")) {
            say(activity, "Open the Add questions page of the faculty portal first");
            return;
        }
        try {
            JSONObject saved = new JSONObject(activity.getSharedPreferences("bot", Context.MODE_PRIVATE)
                    .getString("plan", "{\"error\":\"No plan saved yet. Prepare it in My Excel first.\"}"));
            if (saved.has("error")) {
                say(activity, saved.getString("error"));
                return;
            }
            web.evaluateJavascript(script(activity) + "\nauto(" + saved.getJSONObject("plan") + ");", null);
        } catch (Exception e) {
            say(activity, "Could not start: " + e.getMessage());
        }
    }

    /** After a page load: carries on only if a run was already started on this portal tab. */
    static void resume(Activity activity, WebView web, String url) {
        if (url == null || !url.startsWith("https://faculty.iiu.edu.pk/")) return;
        try {
            web.evaluateJavascript(script(activity) + "\nauto(null);", null);
        } catch (Exception e) {
            say(activity, "Could not continue: " + e.getMessage());
        }
    }

    private static String script(Context context) throws Exception {
        StringBuilder code = new StringBuilder();
        for (String name : new String[]{"addq.js", "auto.js"})
            try (Scanner scanner = new Scanner(context.getAssets().open(name), "UTF-8")) {
                code.append(scanner.useDelimiter("\\A").next()).append('\n');
            }
        return code.toString();
    }

    private static void say(Context context, String text) {
        Toast.makeText(context, text, Toast.LENGTH_LONG).show();
    }
}
