package co.internationalcall.phone;

import android.net.Uri;

/** Which addresses are ours, which belong to a card payment on its way, and which belong outside the app. */
final class Site {
    static final String HOST = "internationalcall.co";
    static final String ORIGIN = "https://" + HOST;

    private Site() {}

    static boolean isWeb(Uri uri) {
        String scheme = uri.getScheme();
        return "https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme);
    }

    static boolean isOurs(Uri uri) {
        return "https".equalsIgnoreCase(uri.getScheme()) && isHostOrUnder(uri.getHost(), HOST);
    }

    /** Stripe's own pages (its checkout, receipts, Link's sign-in): a payment stays in the app, where it returns to. */
    static boolean isPayment(Uri uri) {
        String host = uri.getHost();
        return "https".equalsIgnoreCase(uri.getScheme())
            && (isHostOrUnder(host, "stripe.com") || isHostOrUnder(host, "stripe.network") || isHostOrUnder(host, "link.com"));
    }

    /**
     * Our dialer with the number of a tel: link in it. A number without its country code cannot be placed in a
     * country here, so the dialer then opens empty rather than on a guess.
     */
    static String dialer(Uri tel) {
        String raw = tel.getSchemeSpecificPart() == null ? "" : tel.getSchemeSpecificPart();
        StringBuilder digits = new StringBuilder();
        for (char c : raw.toCharArray()) {
            if (c >= '0' && c <= '9') digits.append(c);
            else if (c == ';' || c == ',' || c == 'p' || c == 'w') break; // an extension or a pause: not the number
        }
        String number = digits.toString();
        boolean international = raw.trim().startsWith("+");
        if (!international && number.startsWith("00")) {
            international = true;
            number = number.substring(2);
        }
        String base = ORIGIN + "/?app=phone";
        return international && number.length() > 5 ? base + "&n=" + number : base;
    }

    private static boolean isHostOrUnder(String host, String site) {
        if (host == null) return false;
        String h = host.toLowerCase(java.util.Locale.ROOT);
        return h.equals(site) || h.endsWith("." + site);
    }
}
