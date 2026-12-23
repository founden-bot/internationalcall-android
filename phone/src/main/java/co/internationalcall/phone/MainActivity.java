package co.internationalcall.phone;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Message;
import android.provider.ContactsContract;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * InternationalCall.co for Android phones without Google (phone/README.md). The calling, the prices and the account are
 * our website, in the phone's own web view; what only an app can do is here: the microphone, a call that goes on with
 * the screen locked (LiveCall), a number from the contacts or from a tel: link in another app, sharing. Credit is bought
 * on our own checkout, as on the website.
 */
public final class MainActivity extends Activity implements Bridge.Host {
    static final String TAG = "InternationalCall";
    static final String ACTION_BACK_TO_CALL = "co.internationalcall.phone.BACK_TO_CALL";
    private static final int ASK_MICROPHONE = 1;
    private static final int PICK_CONTACT = 2;
    private static final int PICK_FILE = 3;
    /** The first Chromium whose web view reads our pages' scripts (String.replaceAll; 74 does not get past the first). */
    private static final int OLDEST_WEB_VIEW = 85;

    private FrameLayout root;
    private PageView web;
    private ProgressBar loading;
    private View offline;
    private boolean failed;
    private Dialog popup;
    private LiveCall call;
    private PermissionRequest microphoneAsked;
    private Bridge.Answer contactAsked;
    private ValueCallback<Uri[]> fileAsked;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.page));
        loading = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        offline = offlineView();
        setContentView(root);
        call = new LiveCall(this, live -> web.setInCall(live));
        try {
            if (webViewVersion() < OLDEST_WEB_VIEW) throw new IllegalStateException("web view " + webViewVersion());
            openWebView();
        } catch (RuntimeException noWebView) {
            // The phone's web view is missing, being updated, or too old to run our pages: the same page in its
            // browser, which phones keep up to date on its own.
            Log.w(TAG, "in the browser instead", noWebView);
            openInBrowser(Uri.parse(addressOf(getIntent())));
            finish();
            return;
        }
        if (state == null || web.restoreState(state) == null) web.loadUrl(addressOf(getIntent()));
    }

    /** What a launch asks for: one of our links, a number to call, or the dialer. */
    private String addressOf(Intent intent) {
        Uri asked = intent == null ? null : intent.getData();
        if (asked != null && "tel".equalsIgnoreCase(asked.getScheme())) return Site.dialer(asked);
        if (asked != null && Site.isOurs(asked)) return asked.toString();
        return getString(R.string.start_url);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        // Opening another page ends a live call: with one running, coming back to the app is all this does.
        if (intent.getData() != null && !call.isLive()) web.loadUrl(addressOf(intent));
    }

    // ---- the page

    /** The Chromium version of the phone's web view, or a high number when it does not say. */
    private int webViewVersion() {
        Matcher named = Pattern.compile("Chrome/(\\d+)").matcher(WebSettings.getDefaultUserAgent(this));
        return named.find() ? Integer.parseInt(named.group(1)) : Integer.MAX_VALUE;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void openWebView() {
        web = new PageView(this);
        settle(web);
        WebSettings settings = web.getSettings();
        // How our pages and our Analytics know this app (lib/phone-app.ts on the site).
        settings.setUserAgentString(settings.getUserAgentString() + " InternationalCallAndroid/" + BuildConfig.VERSION_NAME);
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Chrome());
        web.setBackgroundColor(getColor(R.color.page));
        Bridge.open(web, this);
        root.removeAllViews();
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(loading, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(3), Gravity.TOP));
        root.addView(offline, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        offline.setVisibility(View.GONE);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private static void settle(WebView view) {
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false); // the ringing of a call the page places by itself after a payment
        settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setAllowFileAccess(false);
        settings.setGeolocationEnabled(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(view, true); // Stripe's card form runs in frames of its own
    }

    private final class Pages extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri to = request.getUrl();
            if ("tel".equalsIgnoreCase(to.getScheme())) {
                // The phone's own dialer would bill an international call: ours takes it.
                if (!call.isLive()) web.loadUrl(Site.dialer(to));
                return true;
            }
            if (!request.isForMainFrame()) {
                if (Site.isWeb(to)) return false;
                openOutside(to);
                return true;
            }
            if (Site.isOurs(to) || Site.isPayment(to)) return false;
            // A bank's card check on its way between Stripe and us is part of the payment.
            Uri from = view.getUrl() == null ? null : Uri.parse(view.getUrl());
            if (from != null && Site.isWeb(to) && !Site.isOurs(from)) return false;
            openOutside(to);
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap icon) {
            failed = false;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (!failed) offline.setVisibility(View.GONE);
            CookieManager.getInstance().flush();
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (!request.isForMainFrame()) return;
            failed = true;
            offline.setVisibility(View.VISIBLE);
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // The page's process ended (the phone ran short of memory): a fresh page rather than a closed app.
            root.removeView(view);
            view.destroy();
            openWebView();
            web.loadUrl(getString(R.string.start_url));
            return true;
        }
    }

    private final class Chrome extends WebChromeClient {
        @Override
        public void onProgressChanged(WebView view, int progress) {
            loading.setProgress(progress);
            loading.setVisibility(progress < 100 ? View.VISIBLE : View.GONE);
        }

        @Override
        public void onPermissionRequest(PermissionRequest request) {
            boolean microphone = false;
            for (String resource : request.getResources()) microphone |= PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource);
            if (!microphone || !Site.isOurs(request.getOrigin())) {
                request.deny();
                return;
            }
            String[] missing = missingForACall();
            Log.i(TAG, "microphone asked, still to allow: " + missing.length);
            if (missing.length == 0) {
                giveMicrophone(request);
                return;
            }
            microphoneAsked = request;
            requestPermissions(missing, ASK_MICROPHONE);
        }

        @Override
        public void onPermissionRequestCanceled(PermissionRequest request) {
            if (request == microphoneAsked) microphoneAsked = null;
        }

        @Override
        public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message result) {
            openPopup(result);
            return true;
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> answer, FileChooserParams params) {
            if (fileAsked != null) fileAsked.onReceiveValue(null);
            fileAsked = answer;
            try {
                startActivityForResult(params.createIntent(), PICK_FILE);
            } catch (ActivityNotFoundException none) {
                fileAsked = null;
                return false;
            }
            return true;
        }
    }

    // ---- a window a page opens

    /**
     * A page that opens a new window: ours goes on in the app's one page, a payment's (Link's sign-in) stands over it
     * and closes itself, anyone else's opens in the phone's browser. Android tells the address only once the new window
     * loads it, so it starts in a view nobody sees.
     */
    private void openPopup(Message result) {
        WebView window = new WebView(this);
        settle(window);
        window.setWebViewClient(new WebViewClient() {
            private boolean placed;

            private boolean place(Uri to) {
                if (placed || "about".equals(to.getScheme())) return false;
                placed = true;
                if (Site.isPayment(to)) {
                    showPopup(window);
                    return false;
                }
                if (Site.isOurs(to) && !call.isLive()) web.loadUrl(to.toString());
                else openOutside(to);
                window.stopLoading();
                window.post(window::destroy);
                return true;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return request.isForMainFrame() && place(request.getUrl());
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap icon) {
                place(Uri.parse(url));
            }
        });
        window.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onCloseWindow(WebView view) {
                closePopup();
            }
        });
        ((WebView.WebViewTransport) result.obj).setWebView(window);
        result.sendToTarget();
    }

    private void showPopup(WebView window) {
        closePopup();
        popup = new Dialog(this, android.R.style.Theme_DeviceDefault_Light_NoActionBar);
        popup.setContentView(window, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        popup.setOnDismissListener(closed -> {
            popup = null;
            window.loadUrl("about:blank");
            window.destroy();
        });
        popup.show();
    }

    private void closePopup() {
        if (popup != null) popup.dismiss();
    }

    private void openOutside(Uri uri) {
        start(uri, null);
    }

    /**
     * One of our own pages in the phone's browser. This app opens our links itself, so asked for plainly it would be
     * offered here again: the selector asks for what opens any address at all, which is a browser.
     */
    private void openInBrowser(Uri uri) {
        start(uri, new Intent(Intent.ACTION_VIEW, Uri.fromParts("https", "", null)).addCategory(Intent.CATEGORY_BROWSABLE));
    }

    private void start(Uri uri, Intent selector) {
        Intent view = new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        view.setSelector(selector);
        try {
            startActivity(view);
        } catch (ActivityNotFoundException | SecurityException none) {
            Log.w(TAG, "nothing opens " + uri.getScheme(), none);
        }
    }

    // ---- the microphone

    /** The microphone, and with a Bluetooth headset connected the permission Android wants before a call may use it. */
    private String[] missingForACall() {
        List<String> missing = new ArrayList<>();
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) missing.add(Manifest.permission.RECORD_AUDIO);
        if (Build.VERSION.SDK_INT >= 31 && bluetoothHeadset() && !headsetRefused()
            && checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) missing.add(Manifest.permission.BLUETOOTH_CONNECT);
        return missing.toArray(new String[0]);
    }

    private boolean bluetoothHeadset() {
        for (AudioDeviceInfo device : ((AudioManager) getSystemService(Context.AUDIO_SERVICE)).getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
            if (device.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || device.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) return true;
        }
        return false;
    }

    /** Asked once: a person who said no to the headset still calls, on the phone itself. */
    private boolean headsetRefused() {
        return getPreferences(MODE_PRIVATE).getBoolean("headset_refused", false);
    }

    private void giveMicrophone(PermissionRequest request) {
        request.grant(new String[] {PermissionRequest.RESOURCE_AUDIO_CAPTURE});
        call.microphoneGiven();
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        for (int i = 0; i < permissions.length; i++) {
            if (Manifest.permission.BLUETOOTH_CONNECT.equals(permissions[i]) && results[i] != PackageManager.PERMISSION_GRANTED) {
                getPreferences(MODE_PRIVATE).edit().putBoolean("headset_refused", true).apply();
            }
        }
        PermissionRequest request = microphoneAsked;
        if (code != ASK_MICROPHONE || request == null) return;
        microphoneAsked = null;
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) giveMicrophone(request);
        else request.deny();
    }

    // ---- what a page asks of the phone (Bridge)

    @Override
    public void pickContact(Bridge.Answer answer) {
        if (contactAsked != null) contactAsked.give(null);
        contactAsked = answer;
        try {
            startActivityForResult(new Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI), PICK_CONTACT);
        } catch (ActivityNotFoundException none) {
            contactAsked = null;
            answer.give(null);
        }
    }

    @Override
    public boolean share(String text) {
        if (text.isEmpty()) return false;
        startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null));
        return true;
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == PICK_FILE && fileAsked != null) {
            fileAsked.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            fileAsked = null;
        }
        if (code == PICK_CONTACT && contactAsked != null) {
            contactAsked.give(result == RESULT_OK && data != null ? contact(data.getData()) : null);
            contactAsked = null;
        }
    }

    /** The one number the person chose: the phone lets the app read that entry and no other. */
    private JSONObject contact(Uri chosen) {
        if (chosen == null) return null;
        String[] columns = {ContactsContract.CommonDataKinds.Phone.NUMBER, ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME};
        try (Cursor row = getContentResolver().query(chosen, columns, null, null, null)) {
            if (row == null || !row.moveToFirst() || row.getString(0) == null) return null;
            return new JSONObject().put("number", row.getString(0)).put("name", row.getString(1) == null ? "" : row.getString(1));
        } catch (JSONException | SecurityException unreadable) {
            Log.w(TAG, "contact not readable", unreadable);
            return null;
        }
    }

    // ---- the screen

    private View offlineView() {
        TextView title = text(R.string.offline_title, 18, R.color.ink);
        TextView body = text(R.string.offline_body, 15, R.color.muted);
        Button retry = new Button(this);
        retry.setText(R.string.offline_retry);
        retry.setAllCaps(false);
        retry.setOnClickListener(pressed -> {
            if (web.getUrl() == null) web.loadUrl(addressOf(getIntent()));
            else web.reload();
        });
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setGravity(Gravity.CENTER);
        column.setPadding(dp(32), 0, dp(32), 0);
        column.setBackgroundColor(getColor(R.color.page));
        column.setClickable(true);
        for (View part : new View[] {title, body, retry}) {
            LinearLayout.LayoutParams place = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            place.topMargin = dp(12);
            column.addView(part, place);
        }
        return column;
    }

    private TextView text(int words, int size, int color) {
        TextView view = new TextView(this);
        view.setText(words);
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, size);
        view.setTextColor(getColor(color));
        view.setGravity(Gravity.CENTER);
        return view;
    }

    private int dp(int units) {
        return Math.round(units * getResources().getDisplayMetrics().density);
    }

    @Override
    @SuppressWarnings("deprecation") // what every Android version from 7 on understands
    public void onBackPressed() {
        if (web.canGoBack() && !call.isLive()) web.goBack();
        else if (call.isLive()) moveTaskToBack(true); // the call goes on; its notice leads back
        else super.onBackPressed();
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        web.saveState(state);
    }

    @Override
    protected void onDestroy() {
        if (call != null) call.close();
        closePopup();
        if (web != null) {
            root.removeView(web);
            web.destroy();
        }
        super.onDestroy();
    }
}
