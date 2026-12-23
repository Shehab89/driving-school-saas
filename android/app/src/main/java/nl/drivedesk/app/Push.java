package nl.drivedesk.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;
import android.webkit.CookieManager;
import android.webkit.WebView;

import com.google.firebase.messaging.FirebaseMessaging;

import org.json.JSONObject;

/**
 * Tells the server where to send push messages for whoever is signed in: the app posts
 * its Firebase token to /api/push/devices from inside the web page (so the sign-in
 * cookie is used), and keeps the token in a "push_token" cookie so signing out stops
 * the messages for this phone.
 */
final class Push {
    private static final String PREFS = "drivedesk";
    private static final String KEY_TOKEN = "push_token";
    private static String lastRegistered = null;
    private static long lastRegisteredAt = 0;

    private Push() {}

    static boolean configured() {
        return !BuildConfig.FIREBASE_PROJECT_ID.isEmpty() && !BuildConfig.FIREBASE_APP_ID.isEmpty()
                && !BuildConfig.FIREBASE_API_KEY.isEmpty() && !BuildConfig.FIREBASE_SENDER_ID.isEmpty();
    }

    static void saveToken(Context c, String token) {
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_TOKEN, token).apply();
        lastRegistered = null; // register the new token on the next page
    }

    /** On a signed-in page of our own server: make sure the server knows this phone. */
    static void register(WebView web, String serverUrl) {
        if (!configured()) return;
        String cached = web.getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_TOKEN, null);
        if (cached != null) { send(web, serverUrl, cached); return; }
        try {
            FirebaseMessaging.getInstance().getToken().addOnSuccessListener(token -> {
                saveToken(web.getContext(), token);
                send(web, serverUrl, token);
            });
        } catch (Exception e) {
            Log.w("DriveDesk", "push: no token", e);
        }
    }

    private static void send(WebView web, String serverUrl, String token) {
        // The cookie lets the server forget this phone when the user signs out.
        CookieManager.getInstance().setCookie(serverUrl, "push_token=" + token + "; Path=/; Max-Age=31536000; Secure; SameSite=Lax");
        // Once per 10 minutes is plenty; a new sign-in (other cookie) registers right away.
        String session = String.valueOf(CookieManager.getInstance().getCookie(serverUrl)).hashCode() + token;
        if (session.equals(lastRegistered) && System.currentTimeMillis() - lastRegisteredAt < 600_000) return;
        lastRegistered = session;
        lastRegisteredAt = System.currentTimeMillis();
        try {
            JSONObject body = new JSONObject()
                    .put("platform", "android")
                    .put("appId", web.getContext().getPackageName().replaceAll("\\.test$", ""))
                    .put("token", token);
            web.evaluateJavascript("fetch('/api/push/devices',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:"
                    + JSONObject.quote(body.toString()) + "}).catch(function(){})", null);
        } catch (Exception e) {
            Log.w("DriveDesk", "push: register failed", e);
        }
    }
}
