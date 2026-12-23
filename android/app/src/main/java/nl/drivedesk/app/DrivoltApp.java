package nl.drivedesk.app;

import android.app.Application;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.util.Log;

import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;

/**
 * Starts Firebase (push notifications only) when the build has a Firebase project, and
 * creates the "Lesson reminders" notification channel. Without a Firebase project the
 * app works as before, just without push.
 */
public class DrivoltApp extends Application {
    static final String CHANNEL = "lesson_reminders";

    @Override
    public void onCreate() {
        super.onCreate();
        NotificationChannel ch = new NotificationChannel(CHANNEL, getString(R.string.push_channel), NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription(getString(R.string.push_channel_description));
        getSystemService(NotificationManager.class).createNotificationChannel(ch);

        if (!Push.configured()) return;
        try {
            if (FirebaseApp.getApps(this).isEmpty()) {
                FirebaseApp.initializeApp(this, new FirebaseOptions.Builder()
                        .setProjectId(BuildConfig.FIREBASE_PROJECT_ID)
                        .setApiKey(BuildConfig.FIREBASE_API_KEY)
                        .setGcmSenderId(BuildConfig.FIREBASE_SENDER_ID)
                        .setApplicationId(BuildConfig.FIREBASE_APP_ID)
                        .build());
            }
        } catch (Exception e) {
            Log.w("DriveDesk", "push: Firebase not started", e);
        }
    }
}
