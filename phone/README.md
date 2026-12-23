# InternationalCall for Android phones without Google

The Google Play app (`app/`) is the website opened in Chrome, and buys credit through Google Play. A phone without
Google's services has neither. This app (package `co.internationalcall.phone`, about 170 KB) brings the website in the
phone's own web view and does natively what only an app can:

- **A call goes on with the screen locked or another app in front.** `LiveCall` sees the microphone being recorded by
  this app (the platform tells it, `AudioRecordingCallback`), shows the call's notice (`LiveCallService`, a foreground
  service for the microphone) and tells the page it is still in sight (`PageView`), so its timers keep their pace.
- **Phone numbers.** `tel:` links in other apps open our dialer with the number; a number from the phone's contacts
  goes into the dialer (`window.__icPhoneApp.ask("pickContact")`), through Android's own picker, so the app never asks
  to read the contacts.
- **Payment** is the website's own checkout, inside the app; a bank's card check and Link's sign-in stay in it too.
- **No Google part**, no advertising or tracking library, and the permissions are the call's only.
- A web view older than Chromium 85 cannot run the website: there the app opens it in the phone's browser.

The page knows the app by `InternationalCallAndroid/<version>` in its user agent and by `window.__icPhoneApp`.

## Build and check

GitHub builds it on every change and opens it on emulators with Android 10, 12, 13 and 14 (`.github/workflows/phone.yml`,
`test/check.mjs`): the dialer, the payment, the microphone, a connection like a call's that has to go on for 20 seconds
with another app in front and 30 seconds with the screen off, `tel:` links, no internet, no crash. Each run is a
release `phone-<n>` with the unsigned app, the pictures and the results.

`-Pstore=<name>` names the store a build is for; it is only the source its visits carry in our own statistics.

A new version: raise `versionCode` and `versionName` in `build.gradle`, let GitHub build it, sign it with the company's
key, and hand it to each store. An update installs only when it is signed with the same key.
