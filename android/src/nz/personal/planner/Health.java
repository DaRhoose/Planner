package nz.personal.planner;
import android.content.Context;
import android.content.pm.PackageManager;
import android.health.connect.AggregateRecordsRequest;
import android.health.connect.AggregateRecordsResponse;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.ReadRecordsRequestUsingFilters;
import android.health.connect.ReadRecordsResponse;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.ActiveCaloriesBurnedRecord;
import android.health.connect.datatypes.AggregationType;
import android.health.connect.datatypes.DistanceRecord;
import android.health.connect.datatypes.ExerciseSessionRecord;
import android.health.connect.datatypes.ExerciseSessionType;
import android.health.connect.datatypes.StepsRecord;
import android.health.connect.datatypes.TotalCaloriesBurnedRecord;
import android.health.connect.datatypes.units.Energy;
import android.health.connect.datatypes.units.Length;
import android.os.OutcomeReceiver;
import android.util.Log;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executor;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;

/** Reads steps and walks that Samsung Health puts into Health Connect. Android 14 and up only. */
class Health {
  static final String[] PERMISSIONS = {
    "android.permission.health.READ_STEPS", "android.permission.health.READ_EXERCISE",
    "android.permission.health.READ_ACTIVE_CALORIES_BURNED", "android.permission.health.READ_TOTAL_CALORIES_BURNED",
    "android.permission.health.READ_DISTANCE", "android.permission.health.READ_HEALTH_DATA_IN_BACKGROUND"};

  static boolean allowed(Context c) { return c.checkSelfPermission(PERMISSIONS[0]) == PackageManager.PERMISSION_GRANTED; }

  private static final Executor DIRECT = new Executor() { public void execute(Runnable r) { r.run(); } };

  private static class Wait<T> implements OutcomeReceiver<T, HealthConnectException> {
    private final CountDownLatch latch = new CountDownLatch(1);
    private T value;
    private Exception error;
    @Override public void onResult(T t) { value = t; latch.countDown(); }
    @Override public void onError(HealthConnectException e) { error = e; latch.countDown(); }
    T get() throws Exception {
      if (!latch.await(3, TimeUnit.SECONDS)) throw new Exception("Health Connect took too long");
      if (error != null) throw error;
      return value;
    }
  }

  /** Null when there is nothing recorded, or that kind of data was not allowed. */
  private static <T> T total(HealthConnectManager m, AggregationType<T> type, Instant from, Instant to) {
    try {
      Wait<AggregateRecordsResponse<T>> w = new Wait<AggregateRecordsResponse<T>>();
      AggregateRecordsRequest<T> request = new AggregateRecordsRequest.Builder<T>(new TimeInstantRangeFilter.Builder().setStartTime(from).setEndTime(to).build())
        .addAggregationType(type).build();
      m.aggregate(request, DIRECT, w);
      return w.get().get(type);
    } catch (Exception e) { Log.i("planner", "health total: " + e); return null; }
  }
  private static void put(JSONObject o, Long steps, Energy energy, Length distance) throws Exception {
    if (steps != null) o.put("steps", steps.longValue());
    if (energy != null) o.put("kcal", Math.round(energy.getInCalories() / 1000));
    if (distance != null) o.put("metres", Math.round(distance.getInMeters()));
  }

  /** {"2026-12-08": {steps, kcal, metres, walks: [...]}, ...} for the last few days. */
  static String read(Context c, int days) {
    JSONObject out = new JSONObject();
    try {
      HealthConnectManager m = c.getSystemService(HealthConnectManager.class);
      ZoneId zone = ZoneId.systemDefault();
      long until = System.currentTimeMillis() + 6000;
      for (int back = 0; back < days && System.currentTimeMillis() < until; back++) {
        LocalDate day = LocalDate.now(zone).minusDays(back);
        Instant from = day.atStartOfDay(zone).toInstant(), to = day.plusDays(1).atStartOfDay(zone).toInstant();
        JSONObject o = new JSONObject();
        put(o, total(m, StepsRecord.STEPS_COUNT_TOTAL, from, to), total(m, ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL, from, to),
          total(m, DistanceRecord.DISTANCE_TOTAL, from, to));
        JSONArray walks = new JSONArray();
        try {
          Wait<ReadRecordsResponse<ExerciseSessionRecord>> w = new Wait<ReadRecordsResponse<ExerciseSessionRecord>>();
          m.readRecords(new ReadRecordsRequestUsingFilters.Builder<ExerciseSessionRecord>(ExerciseSessionRecord.class)
            .setTimeRangeFilter(new TimeInstantRangeFilter.Builder().setStartTime(from).setEndTime(to).build()).build(), DIRECT, w);
          for (ExerciseSessionRecord r : w.get().getRecords()) {
            JSONObject s = new JSONObject();
            int type = r.getExerciseType();
            s.put("name", type == ExerciseSessionType.EXERCISE_SESSION_TYPE_WALKING ? "Walk"
              : type == ExerciseSessionType.EXERCISE_SESSION_TYPE_HIKING ? "Hike" : "Workout");
            s.put("start", r.getStartTime().toEpochMilli());
            s.put("mins", Math.round((r.getEndTime().toEpochMilli() - r.getStartTime().toEpochMilli()) / 60000.0));
            put(s, null, total(m, TotalCaloriesBurnedRecord.ENERGY_TOTAL, r.getStartTime(), r.getEndTime()),
              total(m, DistanceRecord.DISTANCE_TOTAL, r.getStartTime(), r.getEndTime()));
            walks.put(s);
          }
        } catch (Exception e) { Log.i("planner", "health walks: " + e); }
        if (walks.length() > 0) o.put("walks", walks);
        if (o.length() > 0) out.put(day.toString(), o);
      }
    } catch (Exception e) { Log.i("planner", "health: " + e); }
    return out.toString();
  }
}
