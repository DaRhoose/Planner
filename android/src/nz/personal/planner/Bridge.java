package nz.personal.planner;
import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import java.util.UUID;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

public class Bridge {
  private final Context c;
  private final Runnable done;
  private final android.app.Activity screen;
  Bridge(Context c, Runnable done) {
    this.c = c.getApplicationContext(); this.done = done;
    this.screen = c instanceof android.app.Activity ? (android.app.Activity) c : null;
  }
  static SharedPreferences prefs(Context c) { return c.getSharedPreferences("planner", Context.MODE_PRIVATE); }
  // 'none' on phones older than Android 14, 'ask' until the person allows it, then 'ok'.
  @JavascriptInterface public String healthStatus() { return android.os.Build.VERSION.SDK_INT < 34 ? "none" : Health.allowed(c) ? "ok" : "ask"; }
  @JavascriptInterface public void healthConnect() {
    if (screen == null || android.os.Build.VERSION.SDK_INT < 34) return;
    screen.runOnUiThread(new Runnable() { public void run() { screen.requestPermissions(Health.PERMISSIONS, 2); } });
  }
  @JavascriptInterface public String healthRead(int days) { return healthStatus().equals("ok") ? Health.read(c, days) : "{}"; }
  @JavascriptInterface public String load() { return prefs(c).getString("data", ""); }
  @JavascriptInterface public void save(String json) { prefs(c).edit().putString("data", json).commit(); }
  @JavascriptInterface public void schedule(String json) { Scheduler.apply(c, json); }
  @JavascriptInterface public String uuid() { return UUID.randomUUID().toString(); }
  @JavascriptInterface public String hash(String pin, String salt) {
    try {
      byte[] k = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA1").generateSecret(new PBEKeySpec(pin.toCharArray(), salt.getBytes("UTF-8"), 20000, 256)).getEncoded();
      return Base64.encodeToString(k, Base64.NO_WRAP);
    } catch (Exception e) { throw new RuntimeException(e); }
  }
  @JavascriptInterface public void clear(String waiting) {
    android.app.NotificationManager nm = (android.app.NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
    for (android.service.notification.StatusBarNotification n : nm.getActiveNotifications())
      if (n.getId() == 1 && !waiting.contains("\"" + n.getTag() + "\"")) nm.cancel(n.getTag(), 1);
  }
  @JavascriptInterface public int version() {
    try { return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionCode; } catch (Exception e) { return 0; }
  }
  @JavascriptInterface public void open(String url) {
    if (!url.startsWith("https://github.com/DaRhoose/Planner/releases/")) return;
    c.startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url)).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK));
  }
  @JavascriptInterface public void ready() { Screens.ready(c); }
  @JavascriptInterface public int shell() { return Screens.SHELL; }
  @JavascriptInterface public void finished() { if (done != null) done.run(); }
}
