package app.manka.esim;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** App-private, versioned snapshots. The WebView and broadcast receiver share this lock. */
final class Vault {
    private static final String ALIAS = "manka.local.v1";
    private static final int LIMIT = 10 * 1024 * 1024;

    private static AtomicFile file(Context context) {
        return new AtomicFile(new File(context.getNoBackupFilesDir(), "wallet.v1"));
    }

    private static SecretKey key(boolean create) throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(ALIAS)) return (SecretKey) ks.getKey(ALIAS, null);
        if (!create) throw new IllegalStateException("Missing key");
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        kg.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).build());
        return kg.generateKey();
    }

    static synchronized JSONObject read(Context ctx) throws Exception {
        AtomicFile f = file(ctx);
        if (!f.getBaseFile().exists() && !new File(f.getBaseFile() + ".bak").exists()) {
            return new JSONObject("{\"revision\":0,\"cards\":[],\"prefs\":{},\"rates\":{}}");
        }
        byte[] buffer = f.readFully();
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key(false), new GCMParameterSpec(128, buffer, 0, 12));
        return new JSONObject(new String(cipher.doFinal(buffer, 12, buffer.length - 12), StandardCharsets.UTF_8));
    }

    static synchronized long commit(Context ctx, JSONObject next) throws Exception {
        JSONObject previous = read(ctx);
        long rev = previous.getLong("revision");
        if (next.getLong("revision") != rev) return -1;
        next.put("revision", rev + 1);
        next.put("notified", previous.optString("notified", ""));
        byte[] payload = next.toString().getBytes(StandardCharsets.UTF_8);
        if (payload.length > LIMIT) return -2;
        write(ctx, payload);
        return rev + 1;
    }

    static void write(Context ctx, byte[] payload) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key(true));
        byte[] encrypted = cipher.doFinal(payload);
        AtomicFile f = file(ctx);
        FileOutputStream stream = f.startWrite();
        try {
            stream.write(cipher.getIV());
            stream.write(encrypted);
            f.finishWrite(stream);
        } catch (Exception e) {
            f.failWrite(stream);
            throw e;
        }
    }

    static synchronized JSONObject check(Context ctx, boolean scheduled) throws Exception {
        JSONObject state = read(ctx);
        DailyCheck.update(ctx, state, scheduled);
        return state;
    }
}
