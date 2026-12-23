package co.internationalcall.phone;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;

/**
 * Keeps a live call going when the person locks the phone or opens another app, the way the phone's own calls go on.
 * Android takes the microphone and the processor away from an app out of sight unless it says, with a notification,
 * that a call is running: that is all this service does. LiveCall starts and stops it.
 */
public final class LiveCallService extends Service {
    private static final String CHANNEL = "live-call";
    private static final int ID = 1;
    /** Longer than any call: the locks go with the service, and this only bounds a fault. */
    private static final long LONGEST_MS = 6 * 60 * 60 * 1000L;

    private PowerManager.WakeLock cpu;
    private WifiManager.WifiLock wifi;

    static void start(Context context) {
        Intent intent = new Intent(context, LiveCallService.class);
        if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent);
        else context.startService(intent);
    }

    static void stop(Context context) {
        context.stopService(new Intent(context, LiveCallService.class));
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        try {
            if (Build.VERSION.SDK_INT >= 30) startForeground(ID, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            else startForeground(ID, notification());
        } catch (RuntimeException refused) {
            // Android refuses it to an app already out of sight; the call goes on as long as the system lets it.
            Log.w(MainActivity.TAG, "live call service refused", refused);
            stopSelf();
            return START_NOT_STICKY;
        }
        hold();
        return START_NOT_STICKY;
    }

    private Notification notification() {
        NotificationManager notices = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        Notification.Builder builder;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, getString(R.string.call_live), NotificationManager.IMPORTANCE_LOW);
            channel.setShowBadge(false);
            notices.createNotificationChannel(channel);
            builder = new Notification.Builder(this, CHANNEL);
        } else {
            builder = new Notification.Builder(this).setPriority(Notification.PRIORITY_LOW);
        }
        Intent back = new Intent(this, MainActivity.class).setAction(MainActivity.ACTION_BACK_TO_CALL).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return builder
            .setSmallIcon(R.drawable.ic_call)
            .setColor(getColor(R.color.primary))
            .setContentTitle(getString(R.string.call_live))
            .setContentText(getString(R.string.call_live_back))
            .setCategory(Notification.CATEGORY_CALL)
            .setOngoing(true)
            .setUsesChronometer(true)
            .setContentIntent(PendingIntent.getActivity(this, 0, back, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
            .build();
    }

    @SuppressWarnings("deprecation") // WIFI_MODE_FULL_HIGH_PERF is what works with the screen off; its successor does not.
    private void hold() {
        if (cpu == null) {
            cpu = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "internationalcall:live-call");
            cpu.setReferenceCounted(false);
        }
        if (wifi == null) {
            wifi = ((WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE)).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "internationalcall:live-call");
            wifi.setReferenceCounted(false);
        }
        cpu.acquire(LONGEST_MS);
        wifi.acquire();
    }

    @Override
    public void onDestroy() {
        if (cpu != null && cpu.isHeld()) cpu.release();
        if (wifi != null && wifi.isHeld()) wifi.release();
        super.onDestroy();
    }

    /** The app was swiped away: its page, and with it the call, is gone. */
    @Override
    public void onTaskRemoved(Intent rootIntent) {
        stopSelf();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
