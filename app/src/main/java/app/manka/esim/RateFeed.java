package app.manka.esim;

import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.regex.Pattern;
import javax.net.ssl.HttpsURLConnection;

/** Fixed public USD snapshot. No parameters, wallet fields, redirects or WebView requests. */
final class RateFeed {
    static final String URL_STRING = "https://api.exchangerate.fun/latest";
    private static final int MAX_BYTES = 64 * 1024;
    private static final Pattern CODE = Pattern.compile("[A-Z]{3}");

    static JSONObject download(HttpsURLConnection connection, long previous) throws Exception {
        try {
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(8000);
            connection.setRequestProperty("Accept", "application/json");
            if (connection.getResponseCode() != 200 || connection.getContentLengthLong() > MAX_BYTES)
                throw new IOException("Rate service unavailable");
            try (InputStream in = connection.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[4096];
                for (int count; (count = in.read(buf)) != -1;) {
                    if (out.size() + count > MAX_BYTES || Thread.currentThread().isInterrupted())
                        throw new IOException("Rate download interrupted");
                    out.write(buf, 0, count);
                }
                return parse(new String(out.toByteArray(), StandardCharsets.UTF_8),
                        System.currentTimeMillis(), previous);
            }
        } finally {
            connection.disconnect();
        }
    }

    static JSONObject parse(String text, long now, long previous) throws Exception {
        JSONObject data = new JSONObject(text);
        JSONObject rates = data.getJSONObject("rates");
        Object timestamp = data.get("timestamp");
        if (!"USD".equals(data.get("base")) || !(timestamp instanceof Number))
            throw new IOException("Unexpected rate base or time");
        long seconds = ((Number) timestamp).longValue();
        if (((Number) timestamp).doubleValue() != seconds || seconds < (now - 7 * 86400000L + 999) / 1000
                || seconds > (now + 300000L) / 1000 || seconds < previous)
            throw new IOException("Outdated rate data");

        JSONObject quotes = new JSONObject();
        double cny = rates.optDouble("CNY");
        for (Iterator<String> keys = rates.keys(); keys.hasNext();) {
            String code = keys.next();
            if (!CODE.matcher(code).matches()) continue;
            Object value = rates.get(code);
            if (!(value instanceof Number)) throw new IOException("Non-numeric rate");
            double amount = ((Number) value).doubleValue(), cross = cny / amount;
            if (!Double.isFinite(amount) || !(cross > 0 && cross <= 1000000))
                throw new IOException("Invalid rate");
            quotes.put(code, value);
        }
        // Reject truncated responses before replacing a complete offline snapshot.
        if (quotes.length() < 100 || quotes.optDouble("USD") != 1 || !quotes.has("CNY")
                || !quotes.has("EUR") || !quotes.has("JPY") || !quotes.has("HKD"))
            throw new IOException("Incomplete rates");
        return new JSONObject().put("base", "USD").put("timestamp", seconds).put("rates", quotes);
    }
}
