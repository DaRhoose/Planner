package nz.personal.planner;
import android.app.Activity;
import android.app.NotificationManager;
import android.service.notification.StatusBarNotification;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebView;

public class MainActivity extends Activity {
  private WebView web;
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE); // hidden in the recent apps list
    web = new WebView(this);
    web.setFitsSystemWindows(true);
    web.getSettings().setJavaScriptEnabled(true);
    web.getSettings().setAllowFileAccess(true);
    web.setWebChromeClient(new WebChromeClient());
    web.addJavascriptInterface(new Bridge(this, null), "Native");
    setContentView(web);
    web.loadUrl(Screens.start(this));
    if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 1);
  }
  @Override protected void onResume() { super.onResume();
    Screens.check(getApplicationContext());
    NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
    for (StatusBarNotification n : nm.getActiveNotifications()) if (n.getId() == 1) nm.cancel(n.getTag(), 1);
    web.evaluateJavascript("window.appResumed && appResumed()", null); }
  @Override protected void onStop() { super.onStop(); web.evaluateJavascript("window.appPaused && appPaused()", null); }
}
