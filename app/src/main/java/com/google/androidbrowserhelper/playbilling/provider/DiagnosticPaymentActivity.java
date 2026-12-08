// InternationalCall.co: Google Play's payment activity for the app's Digital Goods purchases, with the reason it ended.
//
// WHY. android-browser-helper's own PaymentActivity (billing 1.2.0) has two bugs on Play Billing Library 8.3.0:
// (1) BillingClientImpl.queryProductDetailsAsync invokes onProductDetailsResponse on its background ExecutorService
// thread (verified in billing-8.3.0 bytecode), yet PaymentActivity/BillingResultMerger called @UiThread
// launchBillingFlow and setResult/finish off that background thread (with two unsynchronized INAPP+SUBS callbacks).
// (2) PaymentActivity answers every non-purchase with RESULT_CANCELED, and Chrome drops the reason string, so the
// page only ever saw "Payment app returned RESULT_CANCELED".
//
// Version 1.0.3 (8 Dec 2026) fixes the threading, enables auto service reconnection, ignores service disconnects
// once Google Play's sheet has been launched, explicitly attaches the one-time offer token when present, reports
// unfetched product status codes, and answers non-purchases with RESULT_OK + {error, stage, responseCode,
// debugMessage} (no purchaseToken) so Chrome passes Google's exact reason to src/lib/play-billing-client.ts.
// A successful purchase is answered identically to android-browser-helper ("purchaseToken"), and the server still
// verifies every token with Google before crediting.
//
// It also refuses to run a purchase again when Android recreates the activity (android-browser-helper issue 625).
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
import com.android.billingclient.api.UnfetchedProduct;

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
    private volatile boolean mLaunched;
    private boolean mFinished;

    private final PurchasesUpdatedListener mPurchasesUpdated = new PurchasesUpdatedListener() {
        @Override
        public void onPurchasesUpdated(BillingResult result, @Nullable List<Purchase> purchases) {
            runOnUiThread(() -> {
                if (result.getResponseCode() == BillingClient.BillingResponseCode.OK
                        && purchases != null && !purchases.isEmpty()) {
                    succeed(purchases.get(0).getPurchaseToken());
                } else {
                    failWith("purchase", result, null);
                }
            });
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
                .enableAutoServiceReconnection()
                .build();
        mClient.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(BillingResult result) {
                runOnUiThread(() -> {
                    if (mFinished || mLaunched) return;
                    if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                        failWith("connect", result, null);
                        return;
                    }
                    queryProduct();
                });
            }

            @Override
            public void onBillingServiceDisconnected() {
                // Once Play's sheet has been launched, ProxyBillingActivity owns the flow and onPurchasesUpdated
                // delivers the answer; a background service disconnect must never kill the active purchase.
                runOnUiThread(() -> {
                    if (!mLaunched && !mFinished) {
                        failWith("connect", null, "BillingClient disconnected before launch.");
                    }
                });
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
        mClient.queryProductDetailsAsync(params, (result, details) -> {
            // Play Billing Library 8.3.0 invokes this listener on its background ExecutorService thread.
            // Switch to the main thread before calling @UiThread launchBillingFlow() or Activity.finish().
            runOnUiThread(() -> {
                if (mFinished || mLaunched) return;
                List<ProductDetails> list = details != null ? details.getProductDetailsList() : null;
                if (result.getResponseCode() != BillingClient.BillingResponseCode.OK || list == null || list.isEmpty()) {
                    String extra = "";
                    List<UnfetchedProduct> unfetched = details != null ? details.getUnfetchedProductList() : null;
                    if (unfetched != null && !unfetched.isEmpty()) {
                        UnfetchedProduct u = unfetched.get(0);
                        extra = " (unfetched status " + u.getStatusCode() + ")";
                    }
                    failWith("query", result, "Play Billing did not find product " + mMethodData.sku + extra + ".");
                    return;
                }
                launch(list.get(0));
            });
        });
    }

    private void launch(ProductDetails productDetails) {
        if (mFinished || mLaunched || isFinishing() || isDestroyed()) return;
        BillingFlowParams.ProductDetailsParams.Builder itemBuilder =
                BillingFlowParams.ProductDetailsParams.newBuilder()
                        .setProductDetails(productDetails);
        // Explicitly attach the one-time purchase offer token when Play returns one (PBL 8.x oneTimeProducts).
        List<ProductDetails.OneTimePurchaseOfferDetails> offers = productDetails.getOneTimePurchaseOfferDetailsList();
        if (offers != null && !offers.isEmpty()) {
            String offerToken = offers.get(0).getOfferToken();
            if (offerToken != null && !offerToken.isEmpty()) {
                itemBuilder.setOfferToken(offerToken);
            }
        }
        BillingFlowParams.Builder flowBuilder = BillingFlowParams.newBuilder()
                .setProductDetailsParamsList(Collections.singletonList(itemBuilder.build()));
        if (mMethodData.obfuscatedAccountId != null && !mMethodData.obfuscatedAccountId.isEmpty()) {
            flowBuilder.setObfuscatedAccountId(mMethodData.obfuscatedAccountId);
        }
        mLaunched = true;
        BillingResult result = mClient.launchBillingFlow(this, flowBuilder.build());
        if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
            mLaunched = false;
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

    @Override
    protected void onDestroy() {
        if (mClient != null && mClient.isReady()) {
            mClient.endConnection();
        }
        super.onDestroy();
    }
}
