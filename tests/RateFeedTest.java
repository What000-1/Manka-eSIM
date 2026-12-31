package app.manka.esim;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.cert.Certificate;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

/** JVM regression tests using a real org.json implementation, not android.jar stubs. */
public final class RateFeedTest {
    private static final long NOW = 1798720200000L;
    private static final long STAMP = 1798718400L;

    private static JSONObject sample() throws Exception {
        JSONObject rates = new JSONObject();
        for (int i=0; i<115; i++)
            rates.put("A" + (char)('A'+i/26) + (char)('A'+i%26), i+1);
        rates.put("USD",1).put("CNY",6.6654).put("JPY",162.5235).put("EUR",0.944613)
                .put("HKD",7.842476).put("BTC",0.000019611315).put("ignore",123);
        return new JSONObject().put("base","USD").put("timestamp",STAMP)
                .put("rates",rates).put("unused","ignored");
    }

    private interface Check { void run() throws Exception; }
    private static void rejects(Check check) {
        try { check.run(); } catch (Exception expected) { return; }
        throw new AssertionError("Unexpectedly accepted bad feed");
    }

    private static final class Response extends HttpsURLConnection {
        private final byte[] bytes;
        private final int status;
        boolean closed;
        Response(int status, String body) throws Exception {
            super(new URL(RateFeed.URL_STRING));
            this.status=status;
            this.bytes=body.getBytes(StandardCharsets.UTF_8);
        }
        @Override public void connect() {}
        @Override public boolean usingProxy() { return false; }
        @Override public void disconnect() { closed=true; }
        @Override public int getResponseCode() { return status; }
        @Override public long getContentLengthLong() { return -1; }
        @Override public InputStream getInputStream() { return new ByteArrayInputStream(bytes); }
        @Override public String getCipherSuite() { return null; }
        @Override public Certificate[] getLocalCertificates() { return null; }
        @Override public Certificate[] getServerCertificates() { return null; }
    }

    public static void main(String[] args) throws Exception {
        JSONObject result=RateFeed.parse(sample().toString(),NOW,STAMP);
        assert result.getLong("timestamp")==STAMP;
        assert result.getJSONObject("rates").getDouble("CNY")==6.6654;
        assert !result.has("unused") && !result.getJSONObject("rates").has("ignore");
        rejects(()->RateFeed.parse("bad",NOW,0));
        rejects(()->RateFeed.parse(sample().put("base","EUR").toString(),NOW,0));
        rejects(()->RateFeed.parse(sample().put("timestamp","1798718400").toString(),NOW,0));
        rejects(()->RateFeed.parse(sample().toString(),NOW,STAMP+1));
        rejects(()->RateFeed.parse(sample().toString(),NOW+7*86400000L,0));
        rejects(()->RateFeed.parse(sample().toString(),STAMP*1000-300001,0));
        rejects(()->RateFeed.parse(sample().put("rates",new JSONObject()).toString(),NOW,0));
        for (Object v : new Object[]{null,0,-2,"6.6",1000001,JSONObject.NULL}) {
            JSONObject bad=sample();
            bad.getJSONObject("rates").put("CNY",v);
            rejects(()->RateFeed.parse(bad.toString(),NOW,0));
        }
        Response ok=new Response(200,okBody());
        RateFeed.download(ok,0);
        assert ok.closed && !ok.getInstanceFollowRedirects() && !ok.getUseCaches();
        assert ok.getConnectTimeout()>0 && ok.getReadTimeout()>0;
        for (int status : new int[]{301,404,429,503}) {
            Response failure=new Response(status,"");
            rejects(()->RateFeed.download(failure,0));
            assert failure.closed;
        }
        Response huge=new Response(200,okBody()+" ".repeat(65537));
        rejects(()->RateFeed.download(huge,0));
        assert huge.closed;
        System.out.println("OK Android rate feed validation, size limit, timeouts, redirects and HTTP errors");
    }

    private static String okBody() throws Exception {
        return sample().put("timestamp",System.currentTimeMillis()/1000).toString();
    }
}
