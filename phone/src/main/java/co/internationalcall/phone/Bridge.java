package co.internationalcall.phone;

import android.util.Log;
import android.webkit.WebView;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.Collections;
import java.util.Set;

/**
 * The page's door to what only the app can do (lib/phone-app.ts on the site is the other half). Before any script of our
 * pages runs, window.__icPhoneApp is there: { version, features, ask(action, args) -> Promise }. Only our own site's
 * pages get it, and only their top frame is answered. A web view too old for it (before Chromium 87) has no door: the
 * page still knows the app by its user agent and goes without these extras.
 *
 * Actions:
 * - pickContact            -> { number, name } from the phone's contacts, or null when the person closed the list
 * - share { text?, url? }  -> true when the phone's share sheet opened (navigator.share, which a web view lacks, asks it)
 */
final class Bridge {
    interface Host {
        void pickContact(Answer answer);

        boolean share(String text);
    }

    interface Answer {
        void give(Object result);
    }

    private static final Set<String> OURS = Collections.singleton(Site.ORIGIN);

    private static final String SCRIPT =
        "(function(){if(window.__icPhoneApp||!window.icphone)return;var n=0,w={};"
            + "icphone.onmessage=function(e){var m=JSON.parse(e.data),p=w[m.id];if(!p)return;delete w[m.id];p(m.result)};"
            + "function ask(a,b){return new Promise(function(r){var id=++n;w[id]=r;icphone.postMessage(JSON.stringify({id:id,action:a,args:b||{}}))})}"
            + "window.__icPhoneApp=Object.freeze({version:'" + BuildConfig.VERSION_NAME + "',features:['contacts','share','background-calls'],ask:ask});"
            + "if(!navigator.share){navigator.share=function(d){d=d||{};return ask('share',{text:[d.text||d.title,d.url].filter(Boolean).join(' ')}).then(function(){})};"
            + "navigator.canShare=function(d){return !(d&&d.files&&d.files.length)}}})();";

    private Bridge() {}

    static void open(WebView web, Host host) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return;
        WebViewCompat.addWebMessageListener(web, "icphone", OURS, (view, message, origin, mainFrame, reply) -> {
            if (mainFrame && Site.isOurs(origin)) receive(host, message, reply);
        });
        WebViewCompat.addDocumentStartJavaScript(web, SCRIPT, OURS);
    }

    private static void receive(Host host, WebMessageCompat message, JavaScriptReplyProxy reply) {
        try {
            JSONObject asked = new JSONObject(String.valueOf(message.getData()));
            int id = asked.getInt("id");
            JSONObject args = asked.optJSONObject("args");
            switch (asked.optString("action")) {
                case "pickContact":
                    host.pickContact(result -> answer(reply, id, result));
                    break;
                case "share":
                    answer(reply, id, host.share(args == null ? "" : args.optString("text")));
                    break;
                default:
                    answer(reply, id, null);
            }
        } catch (JSONException notOurs) {
            Log.w(MainActivity.TAG, "unreadable message from the page", notOurs);
        }
    }

    private static void answer(JavaScriptReplyProxy reply, int id, Object result) {
        try {
            reply.postMessage(new JSONObject().put("id", id).put("result", result == null ? JSONObject.NULL : result).toString());
        } catch (JSONException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
