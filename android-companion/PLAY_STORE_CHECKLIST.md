# Google Play release checklist

- [ ] Test Android 10–16 devices and OEM builds, including dual SIM, Bluetooth, call waiting, conference calls, and process recreation.
- [ ] Verify default dialer role grant/revocation.
- [ ] Verify incoming-call UI and notification behavior on Android 13+ and full-screen intent special access on Android 14+.
- [ ] Publish a privacy policy and complete the Data safety form accurately.
- [ ] Provide store listing screenshots and clearly describe the core dialer functionality.
- [ ] Submit restricted-permission declarations only for permissions actually required by shipped core functionality. Do not add SMS or call-log permissions without a qualifying implementation and Play approval.
- [ ] Complete app signing, target API requirements, testing tracks, pre-launch report, and policy review.
- [ ] Keep emergency calls delegated to the preloaded system dialer.
- [ ] Never auto-answer, record, or transmit call content without clear user control and appropriate legal/consent safeguards.

A successful Gradle build or APK artifact is not Google Play approval.
