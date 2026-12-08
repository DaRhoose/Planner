package nz.personal.planner;
import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.Iterator;
import org.json.JSONObject;

/** Screen files that update without reinstalling. Only bundles signed with the app's own key are accepted. */
class Screens {
  static final int SHELL = 1; // raise when the screens start needing something new from the Java side
  private static final String BASE = "https://github.com/DaRhoose/Planner/releases/latest/download/";

  private static int appVersion(Context c) {
    try { return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionCode; } catch (Exception e) { return 0; }
  }
  private static File dir(Context c, int v) { return new File(c.getFilesDir(), "screens-" + v); }
  static synchronized int version(Context c) {
    int v = Bridge.prefs(c).getInt("screens", 0);
    return v > appVersion(c) && new File(dir(c, v), "index.html").exists() ? v : appVersion(c);
  }
  static String url(Context c, String file) {
    int v = version(c);
    return v > appVersion(c) ? "file://" + new File(dir(c, v), file).getAbsolutePath() : "file:///android_asset/" + file;
  }
  /** Called as the app opens. A downloaded version that never finished loading last time is dropped. */
  static synchronized String start(Context c) {
    SharedPreferences p = Bridge.prefs(c);
    if (p.getBoolean("trying", false)) p.edit().putInt("bad", p.getInt("screens", 0)).remove("screens").commit();
    p.edit().putBoolean("trying", version(c) > appVersion(c)).commit();
    return url(c, "index.html");
  }
  static void ready(Context c) { Bridge.prefs(c).edit().putBoolean("trying", false).commit(); }

  private static byte[] read(InputStream in) throws Exception {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    byte[] buf = new byte[8192];
    for (int n; (n = in.read(buf)) > 0; ) { out.write(buf, 0, n); if (out.size() > 4000000) throw new Exception("too big"); }
    in.close();
    return out.toByteArray();
  }
  private static byte[] get(String name) throws Exception {
    HttpURLConnection h = (HttpURLConnection) new URL(BASE + name).openConnection();
    h.setConnectTimeout(10000);
    h.setReadTimeout(20000);
    return read(h.getInputStream());
  }
  static boolean verify(byte[] pub, byte[] body, byte[] sig) throws Exception {
    PublicKey key = KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(pub));
    Signature s = Signature.getInstance("SHA256withRSA");
    s.initVerify(key);
    s.update(body);
    return s.verify(sig);
  }
  static void check(final Context c) {
    new Thread() { public void run() {
      try {
        byte[] body = get("screens.json");
        if (!verify(read(c.getAssets().open("screens.pub")), body, get("screens.sig"))) return;
        JSONObject o = new JSONObject(new String(body, "UTF-8"));
        int v = o.getInt("version");
        if (o.getInt("shell") > SHELL || v <= version(c) || v == Bridge.prefs(c).getInt("bad", 0)) return;
        File d = dir(c, v);
        d.mkdirs();
        JSONObject files = o.getJSONObject("files");
        for (Iterator<String> i = files.keys(); i.hasNext(); ) {
          String name = i.next();
          if (!name.matches("[a-z]+\\.(js|html)")) return;
          FileOutputStream out = new FileOutputStream(new File(d, name));
          out.write(files.getString(name).getBytes("UTF-8"));
          out.close();
        }
        Bridge.prefs(c).edit().putInt("screens", v).commit(); // used from the next time the app opens
      } catch (Exception e) { Log.i("planner", "screen update skipped: " + e); }
    }}.start();
  }
}
