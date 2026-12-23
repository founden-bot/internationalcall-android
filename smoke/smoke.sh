#!/bin/bash
# Opens the app on an emulator in the situations that decide which browser runs it, and says which one did.
# Called by .github/workflows/smoke.yml with the built APKs beside it: new.apk (this commit), before.apk (the last
# released version) and brave.apk (a second browser that can run Trusted Web Activities). Exits 1 when the new app
# crashes or opens in the wrong browser.
PKG=co.internationalcall.app
CHROME=com.android.chrome
BRAVE=com.brave.browser_nightly  # the package name of the APKs Brave publishes on GitHub
mkdir -p out
FAILED=0
top() { adb shell dumpsys activity activities | grep -m1 -E "topResumedActivity|mResumedActivity" | grep -oE "[a-z0-9_.]+/[A-Za-z0-9_.]+" | head -1; }
# open_app <name> <package expected on top>
open_app() {
  adb shell am force-stop $PKG; adb shell am force-stop $CHROME; adb shell am force-stop $BRAVE
  adb logcat -c; adb logcat -b crash -c
  adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
  local got="" i
  for i in $(seq 1 20); do sleep 2; got=$(top); case "$got" in $2/*) break;; esac; done
  sleep 6; got=$(top)
  adb exec-out screencap -p > "out/$1.png"
  adb logcat -d -b crash > "out/$1-crash.txt"
  adb logcat -d | grep -iE "TWALauncher|TwaProviderPicker|LauncherActivity|$PKG" | tail -60 > "out/$1-log.txt"
  local crash=no; grep -q "Process: $PKG" "out/$1-crash.txt" && crash=yes
  local verdict=PASS
  if [ "${got%%/*}" != "$2" ] || [ $crash = yes ]; then verdict=FAIL; [ "$3" = info ] || FAILED=1; fi
  echo "$verdict $1: on top ${got:-nothing}, expected $2, app crashed: $crash" | tee -a out/result.txt
}
default_browser() { adb shell cmd role add-role-holder android.app.role.BROWSER "$1" 0; sleep 2; echo "default browser: $(adb shell cmd role get-role-holders android.app.role.BROWSER)" | tee -a out/result.txt; }

adb shell settings put global window_animation_scale 0
echo "android $(adb shell getprop ro.build.version.release), chrome $(adb shell dumpsys package $CHROME | grep -m1 versionName)" | tee out/result.txt
adb install -r new.apk
default_browser $CHROME
open_app new-chrome-default $CHROME

# A phone number tapped in another app: this app is one of the choices, and it opens with the number in its dialer.
# <name> <tel: link>: what is on top, and a picture of the dialer to read the number from.
open_number() {
  adb shell am force-stop $PKG; adb shell am force-stop $CHROME; adb logcat -b crash -c
  adb shell "am start -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d '$2' $PKG" >/dev/null 2>&1
  local got="" i
  for i in $(seq 1 15); do sleep 2; got=$(top); case "$got" in $CHROME/*) break;; esac; done
  sleep 12; got=$(top)
  adb exec-out screencap -p > "out/$1.png"
  local crash=no verdict=PASS; adb logcat -d -b crash | grep -q "Process: $PKG" && crash=yes
  if [ "${got%%/*}" != "$CHROME" ] || [ $crash = yes ]; then verdict=FAIL; FAILED=1; fi
  case "$got" in *FirstRun*|*Onboarding*) verdict=FAIL; FAILED=1;; esac  # the page was never seen
  echo "$verdict $1: $2 -> on top ${got:-nothing}, app crashed: $crash" | tee -a out/result.txt
}
for A in VIEW DIAL; do
  adb shell "cmd package query-activities --brief -a android.intent.action.$A -d tel:+442079460000" | grep / | sed "s/^ */$A tel: can go to /" | tee -a out/result.txt
done
grep -q "VIEW tel: can go to $PKG" out/result.txt || { echo "FAIL not a choice for a tapped number" | tee -a out/result.txt; FAILED=1; }
# Chrome's own welcome screen would stand over the page, and the page is what this is about.
adb shell "echo '_ --disable-fre --no-first-run --no-default-browser-check' > /data/local/tmp/chrome-command-line"
adb shell am set-debug-app --persistent $CHROME
open_number number-international "tel:+44-20-7946-0000"
open_number number-national "tel:800-829-1040"
adb shell am start -a android.intent.action.VIEW -d tel:+442079460000 >/dev/null 2>&1; sleep 4
echo "a number tapped, no app chosen yet: $(top)" | tee -a out/result.txt; adb exec-out screencap -p > out/number-choice.png
adb shell input keyevent HOME
adb shell am clear-debug-app

adb install -r brave.apk
default_browser $BRAVE
open_app new-other-browser-default $CHROME

adb shell pm disable-user --user 0 $CHROME
open_app new-chrome-switched-off $BRAVE
adb shell pm enable $CHROME

# The last released version in the same situation, for the difference this version makes.
adb uninstall $PKG
adb install -r before.apk
default_browser $BRAVE
open_app before-other-browser-default $BRAVE info
exit $FAILED
