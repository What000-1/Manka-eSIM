package app.manka.esim;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class Schedule {
    static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final Pattern BALANCE = Pattern.compile(
            "(?:([A-Z]{3})\\s*)?([0-9]{1,10}(?:\\.[0-9]{1,4})?)(?:\\s*([A-Z]{3}))?");

    // Keep the same conservative, same-currency parsing as web/planning.js.
    static boolean lowBalance(String balance, String currency, double cost) {
        if (currency.isEmpty() || !Double.isFinite(cost) || cost <= 0) return false;
        Matcher parsed = BALANCE.matcher(balance.trim().toUpperCase(Locale.ROOT));
        if (!parsed.matches() || (parsed.group(1) != null && parsed.group(3) != null)) return false;
        String code = parsed.group(1) == null ? parsed.group(3) : parsed.group(1);
        if (code != null && !code.equals(currency)
                && !(code.matches("RMB|CNY") && currency.matches("RMB|CNY"))) return false;
        return new BigDecimal(parsed.group(2)).compareTo(BigDecimal.valueOf(cost).multiply(BigDecimal.valueOf(2))) < 0;
    }

    static LocalDate advance(LocalDate date, int cycle, String unit) {
        switch (unit) {
            case "day": return date.plusDays(cycle);
            case "month": return date.plusMonths(cycle);
            case "quarter": return date.plusMonths(cycle * 3L);
            case "year": return date.plusYears(cycle);
            default: throw new IllegalArgumentException("Invalid cycle");
        }
    }

    static long nextAlarm(ZonedDateTime now) {
        ZonedDateTime next = now.toLocalDate().atTime(10, 0).atZone(ZONE);
        if (!next.isAfter(now)) next = next.plusDays(1);
        return next.toInstant().toEpochMilli();
    }

    // Interval strings are also used by the settings sheet and browser preview.
    // Only a successful check advances the period. Calendar periods use Beijing time.
    static long nextRates(String interval, long synced, long failed, long now) {
        boolean daily = "daily".equals(interval), monthly = "monthly".equals(interval);
        if (!daily && !monthly && !interval.matches("([1-9]|1[0-9]|2[0-3])h")) return Long.MAX_VALUE;
        if (failed > 0 && failed <= now && failed >= synced) return failed + 3600000L;
        if (synced <= 0 || synced > now) return 0;
        if (!daily && !monthly) {
            return synced + Integer.parseInt(interval.substring(0, interval.length() - 1)) * 3600000L;
        }
        ZonedDateTime last = Instant.ofEpochMilli(synced).atZone(ZONE);
        LocalDate date = last.toLocalDate();
        if (monthly) date = date.withDayOfMonth(1);
        ZonedDateTime next = date.atTime(9, 0).atZone(ZONE);
        if (!next.isAfter(last)) next = daily ? next.plusDays(1) : next.plusMonths(1);
        return next.toInstant().toEpochMilli();
    }

    static boolean needsAlert(long days, int lead, boolean daily) {
        if (days <= 0) return days % 7 == 0;
        return days <= lead && (daily || days == lead || days == 7 || days == 3 || days == 1);
    }
}
