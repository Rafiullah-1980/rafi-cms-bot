package pk.edu.iiu.resulthelper;

import android.app.Activity;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import android.webkit.WebView;
import android.widget.Toast;

import org.json.JSONTokener;

import java.io.OutputStream;
import java.util.Scanner;

/** Saves the outline of the open portal screen to Downloads. Nothing is sent anywhere. */
final class Capture {
    static void save(Activity activity, WebView web) {
        String url = web.getUrl();
        if (!Portal.isUniversity(url)) {
            say(activity, "Capture works only on the faculty portal and CMS");
            return;
        }
        try (Scanner scanner = new Scanner(activity.getAssets().open("capture.js"), "UTF-8")) {
            String code = scanner.useDelimiter("\\A").next();
            web.evaluateJavascript(code + "\ncapture();", result -> write(activity, result));
        } catch (Exception e) {
            say(activity, "Could not capture: " + e.getMessage());
        }
    }

    private static void write(Activity activity, String result) {
        try {
            String text = (String) new JSONTokener(result).nextValue();
            String name = "rafi_screen_" + System.currentTimeMillis() / 1000 + ".txt";
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            values.put(MediaStore.MediaColumns.MIME_TYPE, "text/plain");
            values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            Uri uri = activity.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            try (OutputStream out = activity.getContentResolver().openOutputStream(uri)) {
                out.write(text.getBytes("UTF-8"));
            }
            say(activity, "Saved to Downloads: " + name);
        } catch (Exception e) {
            say(activity, "Could not capture: " + e.getMessage());
        }
    }

    private static void say(Activity activity, String text) {
        Toast.makeText(activity, text, Toast.LENGTH_LONG).show();
    }
}
