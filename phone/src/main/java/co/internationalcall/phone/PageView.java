package co.internationalcall.phone;

import android.content.Context;
import android.view.View;
import android.webkit.WebView;

/** The web view our pages run in. During a call the page is told it is still in sight, so its timers keep their pace. */
final class PageView extends WebView {
    private boolean inCall;
    private int seen = View.VISIBLE;

    PageView(Context context) {
        super(context);
    }

    void setInCall(boolean inCall) {
        this.inCall = inCall;
        super.onWindowVisibilityChanged(inCall ? View.VISIBLE : seen);
    }

    @Override
    protected void onWindowVisibilityChanged(int visibility) {
        seen = visibility;
        super.onWindowVisibilityChanged(inCall ? View.VISIBLE : visibility);
    }
}
