// InternationalCall.co: Google Play's payment activity for the app's Digital Goods purchases, with the reason it ended.
//
// WHY. android-browser-helper's own PaymentActivity (billing 1.2.0) answers every purchase that does not complete with
// RESULT_CANCELED, and Chrome drops the reason it carries, so the page only ever sees "Payment app returned
// RESULT_CANCELED". From 4 to 7 Dec 2026 six different people tapped a credit pack, two of them three and four times,
// and none got through; Google Play has never created an order for the app. Whether they backed out, were declined,
// or Google Play refused the item is in Play's own response code, which only this activity sees. So this copy runs the
// same purchase as 1.2.0 (same checks, same Play Billing calls, the same success answer) and, when it does not end in a
// purchase, answers RESULT_OK with details {"error", "stage", "responseCode", "debugMessage"} and no purchase token:
// Chrome resolves the page's PaymentRequest with those details, the page completes it as "fail", records Google's
// words (src/lib/play-billing-client.ts) and credits nothing, as before. A successful purchase is answered exactly as
// the library does ("purchaseToken"), and the server still verifies every token with Google before crediting.
//
// It also refuses to run a purchase again when Android recreates the activity (android-browser-helper issue 625: the
// library re-launches Play's sheet from the old intent on every recreation).
//
// It sits in the library's package because PaymentVerifier.shouldAllowPayments is package-private.
package com.google.androidbrowserhelper.playbilling.provider;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.os.Bundle;
import android.util.Log;

import androidx.annotation.Nullable;

import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryProductDetailsResult;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public class DiagnosticPaymentActivity extends Activity {
    private static final String TAG = "IcPaymentActivity";
    private static final String METHOD_NAME = "https://play.google.com/billing";

    private BillingClient mClient;
    private MethodData mMethodData;
    private boolean mFinished;

    private final PurchasesUpdatedListener mPurchasesUpdated = new PurchasesUpdatedListener() {
        @Override
        public void onPurchasesUpdated(BillingResult result, @Nullable List<Purchase> purchases) {
            if (result.getResponseCode() == BillingClient.BillingResponseCode.OK
                    && purchases != null && !purchases.isEmpty()) {
                succeed(purchases.get(0).getPurchaseToken());
            } else {
                failWith("purchase", result, null);
            }
        }
    };

    @Override
    public void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (savedInstanceState != null) {
            failWith("recreated", null, "Activity recreated; the purchase is not run again.");
            return;
        }

        ComponentName component = getCallingActivity();
        if (component == null) {
            failWith("caller", null, "Must be launched with startActivityForResult.");
            return;
        }
        if (!PaymentVerifier.shouldAllowPayments(this, component.getPackageName(), TAG)) {
            failWith("verify", null, "Launching app is not verified (" + component.getPackageName() + ").");
            return;
        }

        mMethodData = MethodData.fromIntent(getIntent());
        if (mMethodData == null) {
            failWith("method", null, "Could not parse product ID.");
            return;
        }
        if (mMethodData.isPriceChangeConfirmation || mMethodData.purchaseToken != null
                || mMethodData.replacementMode != null) {
            failWith("method", null, "Only one-time products are sold in this app.");
            return;
        }

        mClient = BillingClient.newBuilder(this)
                .setListener(mPurchasesUpdated)
                .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                .build();
        mClient.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(BillingResult result) {
                if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                    failWith("connect", result, null);
                    return;
                }
                queryProduct();
            }

            @Override
            public void onBillingServiceDisconnected() {
                failWith("connect", null, "BillingClient disconnected.");
            }
        });
    }

    private void queryProduct() {
        List<QueryProductDetailsParams.Product> products = new ArrayList<>();
        products.add(QueryProductDetailsParams.Product.newBuilder()
                .setProductId(mMethodData.sku)
                .setProductType(BillingClient.ProductType.INAPP)
                .build());
        QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder().setProductList(products).build();
        mClient.queryProductDetailsAsync(params, new com.android.billingclient.api.ProductDetailsResponseListener() {
            @Override
            public void onProductDetailsResponse(BillingResult result, QueryProductDetailsResult details) {
                List<ProductDetails> list = details != null ? details.getProductDetailsList() : null;
                if (result.getResponseCode() != BillingClient.BillingResponseCode.OK || list == null || list.isEmpty()) {
                    failWith("query", result, "Play Billing did not find product " + mMethodData.sku + ".");
                    return;
                }
                // Play Billing calls back on the main thread; launch from there.
                launch(list.get(0));
            }
        });
    }

    private void launch(ProductDetails productDetails) {
        BillingFlowParams.ProductDetailsParams item = BillingFlowParams.ProductDetailsParams.newBuilder()
                .setProductDetails(productDetails)
                .build();
        BillingFlowParams flow = BillingFlowParams.newBuilder()
                .setProductDetailsParamsList(Collections.singletonList(item))
                .build();
        BillingResult result = mClient.launchBillingFlow(this, flow);
        if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
            failWith("launch", result, null);
        }
        // Otherwise Play's sheet is open; mPurchasesUpdated answers when it ends.
    }

    private void succeed(String purchaseToken) {
        JSONObject details = new JSONObject();
        try {
            // "token" is deprecated but kept, as the library does.
            details.put("token", purchaseToken);
            details.put("purchaseToken", purchaseToken);
        } catch (JSONException e) {
            throw new RuntimeException(e);
        }
        finishWith(details);
    }

    /** Ends without a purchase, answering RESULT_OK with what Play said and no token (see the header). */
    private void failWith(String stage, @Nullable BillingResult result, @Nullable String note) {
        JSONObject details = new JSONObject();
        try {
            String debug = result != null ? result.getDebugMessage() : null;
            details.put("error", note != null ? note : ("Play Billing ended at " + stage));
            details.put("stage", stage);
            if (result != null) details.put("responseCode", result.getResponseCode());
            if (debug != null && !debug.isEmpty()) details.put("debugMessage", debug);
        } catch (JSONException e) {
            throw new RuntimeException(e);
        }
        Log.w(TAG, "No purchase: " + details);
        finishWith(details);
    }

    private void finishWith(JSONObject details) {
        if (mFinished) return;
        mFinished = true;
        Intent intent = new Intent();
        intent.putExtra("methodName", METHOD_NAME);
        intent.putExtra("details", details.toString());
        setResult(Activity.RESULT_OK, intent);
        if (mClient != null) mClient.endConnection();
        finish();
    }
}
