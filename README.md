# InternationalCall.co for Android

The Google Play app of [InternationalCall.co](https://internationalcall.co): the website opened full screen as a Trusted
Web Activity (package `co.internationalcall.app`), with calling credit bought through Google Play billing.

Every push builds the release bundle unsigned on GitHub's runner (`.github/workflows/build.yml`) and publishes it with
its build log as a release here. Signing and the Google Play upload happen on the company's own machine.
