/*
 * Copyright 2020 Google Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package co.internationalcall.app;

import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;

import com.google.androidbrowserhelper.trusted.ChromeLegacyUtils;
import com.google.androidbrowserhelper.trusted.TwaLauncher;

public class LauncherActivity
        extends com.google.androidbrowserhelper.trusted.LauncherActivity {

    private static final String CHROME = "com.android.chrome";

    /**
     * Opens the app in Chrome whenever Chrome is on the phone, also when another browser is the default one. Credit is
     * sold in the app through Google Play's billing, which only Chrome hands to the page (the Digital Goods API):
     * in another default browser that can open the app (Samsung Internet on Galaxy phones, by the library's own rule of
     * taking the default browser first), the credit screen has nothing to sell. One new install met such a screen three
     * times on 21 Dec 2026 and gave up; its browser was not recorded. Without Chrome, or with Chrome switched off, the
     * library's choice stands.
     */
    @Override
    protected TwaLauncher createTwaLauncher() {
        return chromeCanOpenTheApp()
                ? new TwaLauncher(this, CHROME, Integer.valueOf(getTaskId()))
                : super.createTwaLauncher();
    }

    private boolean chromeCanOpenTheApp() {
        PackageManager pm = getPackageManager();
        try {
            return pm.getApplicationInfo(CHROME, 0).enabled
                    && ChromeLegacyUtils.supportsTrustedWebActivities(pm, CHROME);
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Setting an orientation crashes the app due to the transparent background on Android 8.0
        // Oreo and below. We only set the orientation on Oreo and above. This only affects the
        // splash screen and Chrome will still respect the orientation.
        // See https://github.com/GoogleChromeLabs/bubblewrap/issues/496 for details.
        if (Build.VERSION.SDK_INT > Build.VERSION_CODES.O) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        } else {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        }
    }

    @Override
    protected Uri getLaunchingUrl() {
        // Get the original launch Url.
        Uri uri = super.getLaunchingUrl();

        

        return uri;
    }
}
