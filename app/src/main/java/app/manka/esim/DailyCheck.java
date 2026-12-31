package app.manka.esim;

import android.app.*;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import org.json.JSONArray;
import org.json.JSONObject;
import java.nio.charset.StandardCharsets;
import java.time.ZonedDateTime;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

/** Inexact once-daily wake-up. Android may defer it in Doze. */
public final class DailyCheck extends BroadcastReceiver {
    private static final String ALARM = "app.manka.esim.CHECK";
    private static final String CHANNEL = "expiry";
    static final String SHOW_CALENDAR = "app.manka.esim.CALENDAR";

    @Override public void onReceive(Context ctx, Intent intent) {
        PendingResult pending = goAsync();
        new Thread(() -> {
            try {
                JSONObject state = Vault.check(ctx, true);
                schedule(ctx, state);
                if (!ALARM.equals(intent.getAction())) RateJob.schedule(ctx, true);
            } catch (Exception e) {
                // Keystore may be temporarily unavailable immediately after reboot.
                alarm(ctx, true);
            } finally {
                pending.finish();
            }
        }, "daily-check").start();
    }

    static void schedule(Context ctx, JSONObject state) {
        boolean active = state.optJSONObject("prefs").optBoolean("alerts");
        JSONArray list = state.optJSONArray("cards");
        for (int i = 0; i < list.length() && !active; i++) {
            JSONObject card = list.optJSONObject(i);
            active = !card.optBoolean("archived") && card.optBoolean("autoRenew");
        }
        alarm(ctx, active && list.length() > 0);
    }

    private static void alarm(Context ctx, boolean active) {
        AlarmManager manager = ctx.getSystemService(AlarmManager.class);
        PendingIntent intent = PendingIntent.getBroadcast(ctx, 42,
                new Intent(ctx, DailyCheck.class).setAction(ALARM), PendingIntent.FLAG_IMMUTABLE);
        if (!active) manager.cancel(intent);
        else manager.setInexactRepeating(AlarmManager.RTC_WAKEUP,
                Schedule.nextAlarm(ZonedDateTime.now(Schedule.ZONE)), AlarmManager.INTERVAL_DAY, intent);
    }

    static boolean allowed(Context ctx) {
        NotificationManager manager = ctx.getSystemService(NotificationManager.class);
        NotificationChannel channel = manager.getNotificationChannel(CHANNEL);
        return manager.areNotificationsEnabled() &&
                (channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE);
    }

    static void notify(Context ctx, String title, String message, int id) {
        NotificationManager manager = ctx.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(CHANNEL, "号码到期提醒", NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open = PendingIntent.getActivity(ctx, 3,
                new Intent(ctx, MainActivity.class).setAction(SHOW_CALENDAR)
                        .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_IMMUTABLE);
        if (allowed(ctx)) {
            manager.notify(id, new Notification.Builder(ctx, CHANNEL)
                    .setSmallIcon(R.drawable.notification).setColor(0xff136bfa)
                    .setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true)
                    .setContentIntent(open).setContentTitle(title).setContentText(message).build());
        }
    }

    static void update(Context ctx, JSONObject state, boolean scheduled) throws Exception {
        JSONObject prefs = state.getJSONObject("prefs");
        ZonedDateTime now = ZonedDateTime.now(Schedule.ZONE);
        LocalDate today = now.toLocalDate();
        boolean alerts = scheduled && now.getHour() >= 10 && prefs.optBoolean("alerts") &&
                !today.toString().equals(state.optString("notified")) && allowed(ctx);
        JSONArray cards = state.getJSONArray("cards");
        int due = 0, low = 0;
        int extended = 0;
        for (int i = 0; i < cards.length(); i++) {
            JSONObject card = cards.getJSONObject(i);
            if (card.optBoolean("archived") || card.optBoolean("noRenewal")) continue;
            LocalDate expiry = LocalDate.parse(card.getString("expireDate"));
            long days = ChronoUnit.DAYS.between(today, expiry);
            boolean remind = alerts && !card.optBoolean("muteReminders")
                    && Schedule.needsAlert(days, card.optInt("reminderDays", 15), prefs.optBoolean("daily"));
            if (remind && prefs.optBoolean("balanceAlerts", true) &&
                    Schedule.lowBalance(card.optString("balance"), card.optString("renewCurrency"),
                            card.optDouble("renewCost", 0))) low++;
            if (card.optBoolean("autoRenew") && (days < 0 || (days == 0 && now.getHour() >= 10))) {
                int cycle = card.getInt("cycle");
                String unit = card.getString("cycleUnit");
                LocalDate next = Schedule.advance(today, cycle, unit);
                if (next.getYear() <= 9999) {
                    JSONArray history = card.getJSONArray("renewalHistory");
                    JSONObject record = new JSONObject().put("renewedAt", now.toInstant().toString())
                            .put("source", "auto").put("mode", "fromToday")
                            .put("cycle", cycle).put("cycleUnit", unit)
                            .put("previousStartDate", card.opt("startDate"))
                            .put("previousExpireDate", expiry.toString())
                            .put("newExpireDate", next.toString());
                    JSONObject tasks = card.optJSONObject("tasks");
                    if (tasks != null && tasks.has("done")) {
                        record.put("previousDone", tasks.getJSONArray("done"));
                        tasks.put("done", new JSONArray());
                    }
                    history.put(record);
                    if (history.length() > 20) history.remove(0);
                    card.put("startDate", today.toString()).put("expireDate", next.toString());
                    extended++;
                    continue;
                }
            }
            if (remind) due++;
        }
        if (due != 0 || low != 0) {
            String message = due > 0 ? "有 " + due + " 个号码需要关注。" : "";
            message += low > 0 ? low + " 张卡余额不够续两次，请核对充值。" : "点按查看到期日历。";
            notify(ctx, "漫卡 · 保号提醒", message, 1);
            state.put("notified", today.toString());
        }
        if (extended != 0) {
            state.put("revision", state.getLong("revision") + 1);
            JSONObject backup = state.optJSONObject("backup");
            if (backup == null) backup = new JSONObject();
            state.put("backup", backup.put("changes", backup.optLong("changes") + extended));
        }
        if (extended != 0 || due != 0 || low != 0) Vault.write(ctx, state.toString().getBytes(StandardCharsets.UTF_8));
    }
}
