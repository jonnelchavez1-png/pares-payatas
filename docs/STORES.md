# Putting Pares Payatas in an app store

The app is a PWA. Today it installs from the browser ("Install App" in Settings). A store listing is optional, and each store needs different work.

## Google Play (the easy one)

A PWA can be wrapped as a **Trusted Web Activity (TWA)**: a thin Android app that opens the live site full-screen. Web Bluetooth keeps working in Chrome, so the receipt printer works.

What you need (these are accounts and decisions only the owner can make):
1. A Google Play developer account (one-time fee, about US$25).
2. The final public address of the app (your own domain on Cloudflare).
3. A short **privacy policy URL**: use `https://<your-domain>/privacy.html` (already in this repo).

Steps:
1. Go to <https://www.pwabuilder.com>, enter the address, and choose **Android**. (Or use Bubblewrap, Google's command-line tool.) It reads `manifest.webmanifest` and builds a signed `.aab` file. **Keep the signing key safe: losing it means you cannot update the app.**
2. PWABuilder shows a `assetlinks.json` file with your signing key's fingerprint. Put it in this repo as `.well-known/assetlinks.json` so it is served at `https://<your-domain>/.well-known/assetlinks.json`. Without it, Android shows a browser address bar inside the app.
3. In Play Console, create the app and upload the `.aab`. Fill in:
   * short description (80 characters) and full description,
   * icon 512×512 (use `icons/icon-512.png`), feature graphic 1024×500, and 2 to 8 phone screenshots,
   * content rating questionnaire,
   * **Data safety form**: the app collects **no** data (see `privacy.html`),
   * the privacy policy URL above.
4. New personal developer accounts must run a **closed test with a minimum number of testers for a minimum number of days before production**. Check Play Console for the current numbers, because Google changes them.

Everything in the manifest that stores look at is already there: `name`, `short_name`, `id`, `start_url`, `scope`, `display: standalone`, `lang`, `categories`, and 192 / 512 / maskable icons.

## Apple App Store (the hard one)

Apple does not accept a plain website or PWA. It needs a native app (for example with **Capacitor**), built on a **Mac with Xcode**, with an Apple Developer account (about US$99 per year).

Two problems to know about before starting:
1. **Guideline 4.2 (minimum functionality).** Apps that are only a website in a frame are often rejected. A working offline POS with printing, files and local storage is a better case, but it is a judgement call by the reviewer.
2. **Bluetooth printing does not work in iPhone Safari or in a Capacitor WebView**, because Apple does not support Web Bluetooth. Today on iPhone the printer works only through the Bluefy browser.
   * Fix: in the native shell, use a Bluetooth LE plugin (for example `@capacitor-community/bluetooth-le`) and write the **same ESC/POS bytes** that `js/escpos.js` already produces. Only the *transport* in `js/printer-connection.js` needs a second implementation (native instead of `navigator.bluetooth`). Receipts, slips and reports do not change.
   * Without that work, an iOS version can still print through the system print dialog (AirPrint printers) and share a receipt as text or PDF.

## Before any store: real-device checklist

The automated tests cannot cover these, so do them once on real hardware:
- [ ] 58 mm and 80 mm Bluetooth printers: receipt, kitchen slip, day report, Delivery and Senior/PWD receipts, Peso sign and Filipino letters.
- [ ] Android Chrome and iPhone Safari: install, open offline, Backup then Restore on a second device.
- [ ] A day of real use: Open Kaha, sell with cash/QR/utang/Delivery, Close Kaha, then compare with the paper record.
- [ ] The monthly ZIP opens in Excel and Google Sheets and the totals match the Buod screen.
