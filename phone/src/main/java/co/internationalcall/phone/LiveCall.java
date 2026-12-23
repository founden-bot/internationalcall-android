package co.internationalcall.phone;

import android.app.Activity;
import android.content.Context;
import android.media.AudioManager;
import android.media.AudioRecordingConfiguration;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.WindowManager;

import java.util.List;

/**
 * Knows when a call is live, without the page having to say so: a call here is the website's dialer, which holds the
 * microphone exactly while a call runs (the iPhone app reads the same sign, ios/InternationalCall/LiveCall.swift).
 * Android tells an app when recording starts and stops on the phone; it counts here once our page was given the
 * microphone, until the last recording ends.
 *
 * While a call is live the screen stays on, the page goes on running out of sight, and LiveCallService keeps the call
 * going with the screen locked.
 */
final class LiveCall extends AudioManager.AudioRecordingCallback {
    interface Listener {
        void onLive(boolean live);
    }

    private final Activity activity;
    private final AudioManager audio;
    private final Listener listener;
    private boolean asked;
    private boolean live;

    LiveCall(Activity activity, Listener listener) {
        this.activity = activity;
        this.listener = listener;
        audio = (AudioManager) activity.getSystemService(Context.AUDIO_SERVICE);
        audio.registerAudioRecordingCallback(this, new Handler(Looper.getMainLooper()));
    }

    boolean isLive() {
        return live;
    }

    /** Our page was just given the microphone. */
    void microphoneGiven() {
        asked = true;
        onRecordingConfigChanged(audio.getActiveRecordingConfigurations());
    }

    @Override
    public void onRecordingConfigChanged(List<AudioRecordingConfiguration> recordings) {
        boolean recording = !recordings.isEmpty();
        boolean now = asked && recording;
        if (live && !recording) asked = false;
        if (now == live) return;
        live = now;
        Log.i(MainActivity.TAG, live ? "call live" : "call over");
        if (live) activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        try {
            if (live) LiveCallService.start(activity);
            else LiveCallService.stop(activity);
        } catch (RuntimeException refused) {
            Log.w(MainActivity.TAG, "live call service refused", refused);
        }
        listener.onLive(live);
    }

    void close() {
        audio.unregisterAudioRecordingCallback(this);
        if (live) LiveCallService.stop(activity);
        live = false;
    }
}
