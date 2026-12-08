package nz.personal.planner;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.webkit.WebView;
import org.json.JSONObject;

public class Receiver extends BroadcastReceiver {
  private static final int IMMUTABLE = Scheduler.IMMUTABLE;

  // Channels arrived after the SDK this is compiled against, so they are reached by name.
  private static void channel(NotificationManager nm, String id, String name, boolean alarm) throws Exception {
    Class<?> ch = Class.forName("android.app.NotificationChannel");
    Object o = ch.getConstructor(String.class, CharSequence.class, int.class).newInstance(id, name, 4);
    ch.getMethod("enableVibration", boolean.class).invoke(o, true);
    if (alarm) {
      AudioAttributes a = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build();
      ch.getMethod("setSound", Uri.class, AudioAttributes.class).invoke(o, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM), a);
      ch.getMethod("setVibrationPattern", long[].class).invoke(o, new long[]{0, 800, 600, 800});
    }
    NotificationManager.class.getMethod("createNotificationChannel", ch).invoke(nm, o);
  }

  @Override public void onReceive(final Context c, Intent in) {
    NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
    try {
      if ("done".equals(in.getAction())) {
        nm.cancel(in.getStringExtra("task"), 1);
        background(c, "?done=" + Uri.encode(in.getStringExtra("task")) + "&due=" + Uri.encode(in.getStringExtra("due")));
        return;
      }
      if ("stop".equals(in.getAction())) {
        nm.cancel(in.getStringExtra("tag"), 2);
        background(c, "?stop=" + Uri.encode(in.getStringExtra("tag")) + "&day=" + Uri.encode(in.getStringExtra("day")));
        return;
      }
      JSONObject o = new JSONObject(in.getStringExtra("item"));
      if (o.getString("kind").equals("sync")) { background(c, ""); return; }
      boolean alarm = o.getString("kind").equals("alarm");
      boolean loud = "high".equals(o.optString("urgency"));
      String id = loud ? "alarm" : "task";
      Notification.Builder b = new Notification.Builder(c);
      if (Build.VERSION.SDK_INT >= 26) {
        channel(nm, id, loud ? "High urgency" : "Reminders", loud);
        Notification.Builder.class.getMethod("setChannelId", String.class).invoke(b, id);
      }
      PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), IMMUTABLE);
      b.setSmallIcon(R.drawable.stat).setContentTitle(o.getString("title")).setContentText(alarm ? "Alarm" : "Not done yet")
       .setContentIntent(open).setAutoCancel(!loud).setPriority(Notification.PRIORITY_MAX).setVisibility(Notification.VISIBILITY_PRIVATE)
       .setCategory(loud ? Notification.CATEGORY_ALARM : Notification.CATEGORY_REMINDER);
      String tag = alarm ? o.getString("alarmId") : o.getString("taskId");
      Intent act = new Intent(c, Receiver.class).setAction(alarm ? "stop" : "done").setData(Uri.parse("planner://act/" + Uri.encode(o.getString("key"))));
      if (alarm) act.putExtra("tag", tag).putExtra("day", o.getString("day")); else act.putExtra("task", tag).putExtra("due", o.getString("due"));
      PendingIntent pi = PendingIntent.getBroadcast(c, 0, act, Scheduler.UPDATE | IMMUTABLE);
      b.addAction(R.drawable.stat, alarm ? "Stop" : "Done", pi);
      if (loud) { b.setFullScreenIntent(open, true); b.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)); if (alarm) b.setDeleteIntent(pi); }
      else b.setDefaults(Notification.DEFAULT_ALL);
      Notification n = b.build();
      if (loud) n.flags |= Notification.FLAG_INSISTENT; // keeps ringing until stopped
      nm.notify(tag, alarm ? 2 : 1, n);
      background(c, ""); // top up the week ahead
    } catch (Exception e) { Log.e("planner", "receive", e); }
  }

  private void background(final Context c, final String query) {
    final PendingResult result = goAsync();
    final Handler h = new Handler(Looper.getMainLooper());
    h.post(new Runnable() { public void run() {
      final WebView w = new WebView(c.getApplicationContext());
      final boolean[] closed = {false};
      final Runnable close = new Runnable() { public void run() { if (!closed[0]) { closed[0] = true; w.destroy(); result.finish(); } } };
      w.getSettings().setJavaScriptEnabled(true);
      w.getSettings().setAllowFileAccess(true);
      w.addJavascriptInterface(new Bridge(c, new Runnable() { public void run() { h.post(close); } }), "Native");
      w.loadUrl(Screens.url(c, "bg.html") + query);
      h.postDelayed(close, 9500);
    }});
  }
}
