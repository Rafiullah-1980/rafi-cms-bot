package pk.edu.iiu.resulthelper;

import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.webkit.WebChromeClient;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Android can withdraw access to a picked file before the page reads it.
 * The file is copied into the app's private cache at once and the page reads that copy.
 */
final class Picked {
    static Uri[] copy(Context context, int result, Intent data) {
        Uri[] picked = WebChromeClient.FileChooserParams.parseResult(result, data);
        if (picked == null || picked.length == 0) return null;
        try {
            Uri source = picked[0];
            String name = "file";
            try (Cursor c = context.getContentResolver().query(source, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                if (c != null && c.moveToFirst() && c.getString(0) != null) name = c.getString(0);
            }
            File folder = new File(new File(context.getCacheDir(), "picked"), String.valueOf(System.nanoTime()));
            if (!folder.mkdirs()) throw new Exception("no space");
            File target = new File(folder, name.replaceAll("[/\\\\]", "_"));
            try (InputStream in = context.getContentResolver().openInputStream(source);
                 OutputStream out = new FileOutputStream(target)) {
                byte[] buffer = new byte[16384];
                for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
            }
            return new Uri[]{Uri.fromFile(target)};
        } catch (Exception e) {
            Toast.makeText(context, "Cannot read this file. Save it to the phone's Downloads folder and choose it from there.",
                    Toast.LENGTH_LONG).show();
            return null;
        }
    }

    /** Copies hold student data, so they are removed when the app starts again. */
    static void clear(Context context) {
        delete(new File(context.getCacheDir(), "picked"));
    }

    private static void delete(File file) {
        File[] inside = file.listFiles();
        if (inside != null) for (File f : inside) delete(f);
        file.delete();
    }
}
