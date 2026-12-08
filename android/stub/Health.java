package nz.personal.planner;
import android.content.Context;
/** Stand-in for local builds without the Android 14 platform. Never released. */
class Health {
  static final String[] PERMISSIONS = {};
  static boolean allowed(Context c) { return false; }
  static String read(Context c, int days) { return "{}"; }
}
