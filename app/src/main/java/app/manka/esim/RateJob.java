package app.manka.esim;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PersistableBundle;
import org.json.JSONObject;
import java.io.IOException;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import javax.net.ssl.HttpsURLConnection;

/** One network-constrained wake-up per deadline, independent of the reminder alarm. */
public final class RateJob extends JobService {
    private static final int ID = 73;
    private static final ExecutorService worker = Executors.newSingleThreadExecutor();
    private Future<?> running;
    private JobParameters current;

    // Only public quotes and timestamps live here. A background update must never
    // advance the encrypted wallet revision or invalidate an open card editor.
    private static SharedPreferences store(Context ctx) {
        return ctx.getSharedPreferences("public-rates", Context.MODE_PRIVATE);
    }

    static String cache(Context ctx) {
        return store(ctx).getString("cache", "{}");
    }

    private static JSONObject snapshot(Context ctx) {
        try { return new JSONObject(cache(ctx)); }
        catch (Exception invalid) { return new JSONObject(); }
    }

    private static long deadline(Context ctx, JSONObject data, long now) throws Exception {
        String interval = Vault.read(ctx).getJSONObject("prefs").optString("rateInterval", "manual");
        return Schedule.nextRates(interval, data.optLong("syncedAt"), data.optLong("failedAt"), now);
    }

    static void schedule(Context context, boolean clockChanged) {
        Context ctx = context.getApplicationContext();
        worker.execute(() -> plan(ctx, clockChanged));
    }

    private static void plan(Context ctx, boolean clockChanged) {
        try {
            long now = System.currentTimeMillis();
            long due = deadline(ctx, snapshot(ctx), now);
            JobScheduler scheduler = ctx.getSystemService(JobScheduler.class);
            JobInfo pending = scheduler.getPendingJob(ID);
            if (due == Long.MAX_VALUE) {
                if (pending != null) scheduler.cancel(ID);
                return;
            }
            if (!clockChanged && pending != null && pending.getExtras().getLong("due") == due) return;
            PersistableBundle extras = new PersistableBundle();
            extras.putLong("due", due);
            JobInfo job = new JobInfo.Builder(ID, new ComponentName(ctx, RateJob.class))
                    .setMinimumLatency(Math.max(0, due - now))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPersisted(true).setExtras(extras).build();
            if (scheduler.schedule(job) != JobScheduler.RESULT_SUCCESS)
                android.util.Log.w("MankaRates", "Background scheduling unavailable");
        } catch (Exception e) {
            // A locked keystore or unavailable scheduler must not prevent wallet use.
            android.util.Log.w("MankaRates", "Will check again on resume");
        }
    }

    // Foreground and background requests share this executor. Recheck the saved
    // frequency just before accessing the network, including after a queued job.
    private static boolean sync(Context ctx, boolean manual, Network network) {
        JSONObject data = snapshot(ctx);
        try {
            long now = System.currentTimeMillis();
            if (!manual && deadline(ctx, data, now) > now) return true;
            JSONObject old = data.optJSONObject("quote");
            URL url = new URL(RateFeed.URL_STRING);
            try {
                // A job can be the first component in a new process. Network.openConnection
                // needs ConnectivityManager for the proxy settings even without a WebView.
                if (network != null && ctx.getSystemService(ConnectivityManager.class) == null)
                    throw new IOException("Connectivity service unavailable");
                HttpsURLConnection connection = (HttpsURLConnection) (network == null
                        ? url.openConnection() : network.openConnection(url));
                JSONObject quote = RateFeed.download(connection, old == null ? 0 : old.optLong("timestamp"));
                data = new JSONObject().put("quote", quote).put("syncedAt", System.currentTimeMillis());
            } catch (Exception failed) {
                data.put("failedAt", System.currentTimeMillis());
            }
            return !Thread.currentThread().isInterrupted() &&
                    store(ctx).edit().putString("cache", data.toString()).commit();
        } catch (Exception unavailable) { return false; }
    }

    static void request(Context context, boolean manual, java.util.function.Consumer<Boolean> done) {
        Context ctx = context.getApplicationContext();
        worker.execute(() -> {
            boolean saved = sync(ctx, manual, null);
            done.accept(saved);
            if (saved) plan(ctx, false);
        });
    }

    @Override public boolean onStartJob(JobParameters params) {
        current = params;
        Network network = Build.VERSION.SDK_INT >= 28 ? params.getNetwork() : null;
        running = worker.submit(() -> {
            boolean saved = sync(this, false, network);
            new Handler(Looper.getMainLooper()).post(() -> {
                if (current != params) return;
                current = null;
                jobFinished(params, !saved);
                if (saved) schedule(this, true);
            });
        });
        return true;
    }

    @Override public boolean onStopJob(JobParameters params) {
        if (current == params) {
            current = null;
            running.cancel(true);
        }
        return true;
    }
}
