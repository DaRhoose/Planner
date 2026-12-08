package nz.personal.planner;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.util.Log;
import org.json.JSONArray;
import org.json.JSONObject;

class Scheduler {
  static final int IMMUTABLE = 0x04000000, UPDATE = PendingIntent.FLAG_UPDATE_CURRENT;
  private static Intent intent(Context c, String key) { return new Intent(c, Receiver.class).setAction("fire").setData(Uri.parse("planner://" + Uri.encode(key))); }
  static synchronized void apply(Context c, String json) {
    AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
    try {
      JSONArray old = new JSONArray(Bridge.prefs(c).getString("schedule", "[]"));
      for (int i = 0; i < old.length(); i++) am.cancel(PendingIntent.getBroadcast(c, 0, intent(c, old.getJSONObject(i).getString("key")), UPDATE | IMMUTABLE));
      Bridge.prefs(c).edit().putString("schedule", json).commit();
      JSONArray list = new JSONArray(json);
      for (int i = 0; i < list.length(); i++) {
        JSONObject o = list.getJSONObject(i);
        long at = o.getLong("at");
        if (at <= System.currentTimeMillis()) continue;
        Intent in = intent(c, o.getString("key")).putExtra("item", o.toString());
        PendingIntent pi = PendingIntent.getBroadcast(c, 0, in, UPDATE | IMMUTABLE);
        try {
          if (o.getString("kind").equals("alarm")) {
            PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), IMMUTABLE);
            am.setAlarmClock(new AlarmManager.AlarmClockInfo(at, open), pi);
          } else am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        } catch (SecurityException e) { am.set(AlarmManager.RTC_WAKEUP, at, pi); }
      }
    } catch (Exception e) { Log.e("planner", "schedule", e); }
  }
}
