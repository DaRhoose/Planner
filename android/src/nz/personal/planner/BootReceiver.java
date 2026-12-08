package nz.personal.planner;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
public class BootReceiver extends BroadcastReceiver {
  @Override public void onReceive(Context c, Intent in) { Scheduler.apply(c, Bridge.prefs(c).getString("schedule", "[]")); }
}
