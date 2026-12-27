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

    static void storeMarks(Context context, String csv) {
        context.getSharedPreferences("bot", Context.MODE_PRIVATE).edit().putString("marks", csv).apply();
    }

    static void cms(Activity activity, WebView web) {
        if (!Portal.isCms(web.getUrl())) {
            say(activity, "CMS Auto works on the CMS only. Tap CMS and open the class first.");
            return;
        }
        try {
            String marks = activity.getSharedPreferences("bot", Context.MODE_PRIVATE).getString("marks", "");
            web.evaluateJavascript(read(activity, "core.js", "addq.js", "cms.js") + "\ncms(" + JSONObject.quote(marks) + ");", null);
        } catch (Exception e) {
            say(activity, "Could not start: " + e.getMessage());
        }
    }

    static void addQuestions(Activity activity, WebView web) {
        String url = web.getUrl();
        if (!Portal.is(url)) {
            say(activity, "Add Qs works on the Faculty portal only. Tap Faculty and open your course first.");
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
        if (!Portal.is(url)) return;
        try {
            web.evaluateJavascript(script(activity) + "\nauto(null);", null);
        } catch (Exception e) {
            say(activity, "Could not continue: " + e.getMessage());
        }
    }

    private static String script(Context context) throws Exception {
        return read(context, "addq.js", "auto.js");
    }

    private static String read(Context context, String... names) throws Exception {
        StringBuilder code = new StringBuilder();
        for (String name : names)
            try (Scanner scanner = new Scanner(context.getAssets().open(name), "UTF-8")) {
                code.append(scanner.useDelimiter("\\A").next()).append('\n');
            }
        return code.toString();
    }

    private static void say(Context context, String text) {
        Toast.makeText(context, text, Toast.LENGTH_LONG).show();
    }
}
