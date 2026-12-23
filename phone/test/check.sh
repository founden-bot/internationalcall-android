#!/bin/bash
# Opens the debug build on the emulator and drives it through the web view's own debugging door (check.mjs): our site
# in it, the pay step, the microphone, a call-like connection that goes on with another app in front and the screen
# off, a tel: link. Results in out/. Called by .github/workflows/phone.yml.
PKG=co.internationalcall.phone
mkdir -p out
adb install -r phone-debug.apk
adb shell pm grant $PKG android.permission.RECORD_AUDIO
adb logcat -c
adb shell am start -W -n $PKG/.MainActivity > out/start.txt
sleep 12
node check.mjs 2>&1 | tee out/log.txt
CODE=${PIPESTATUS[0]}
adb logcat -d | grep -E "InternationalCall|FATAL|AndroidRuntime: .*co.internationalcall|chromium.*(ERROR|Uncaught)|AudioFlinger|AudioRecord|cr_" | tail -120 > out/logcat.txt
adb logcat -d -v time | grep -vE "chatty|WifiService|GnssLocation|netd|zygote" | tail -6000 | gzip > out/full-logcat.txt.gz
exit $CODE
