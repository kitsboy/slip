# Camera scanning on a real phone

slip scans QR codes with the phone's camera where the browser allows it. Nothing is uploaded:
frames stay on the device and are discarded after each look.

## How the scan works

Two readers exist, chosen at run time:

1. **Native `BarcodeDetector`** where the browser ships it (Chrome on Android, Chromium on
   desktop). Fast and battery-cheap.
2. **Bundled decoder** (`@paulmillr/qr`, about 13 KB gzipped) for browsers without
   `BarcodeDetector` — Safari on iPhone, Firefox. Each tick paints the video frame onto a scratch
   canvas capped at 720 px on its long edge and decodes it in JavaScript.

The camera button appears only when `cameraScannerAvailable()` is true: a secure context
(`https://` or `localhost`) plus either `BarcodeDetector` or `navigator.mediaDevices.getUserMedia`.
Where neither exists the field says paste the code instead of offering a dead button.

## The human pass (the one a robot cannot do)

1. Open `https://slip.giveabit.io/` on the phone (HTTPS is required for the camera).
2. Go to **Setup → Wallets → Add a wallet** (or the cart's **Scan an item** search).
3. Tap **camera**. The browser asks for camera permission; allow it.
4. Point at a wallet's zpub/descriptor QR (or an item QR from the catalog).
5. The decoded text lands in the field and the scan line says what kind of code it was.
6. Tap **camera** again and stop; the stream must stop too (test the torch/indicator off).

## What the messages mean

| Message | Cause | What to do |
| --- | --- | --- |
| The browser blocked the camera… | permission denied | allow camera for the site in the address bar, press camera again |
| No camera was found… | no lens / constraint mismatch | paste the code |
| The camera could not start… | other `getUserMedia` failure | paste the code |
| that code is not something slip can use | QR decoded, but not a slip wallet/proof/address/invoice | check you scanned the right code |
| this browser has no built-in barcode reader… | only shown before the bundled decoder existed; no longer expected | paste the code if you see it |

`Permissions-Policy: camera=(self)` in `public/_headers` keeps the camera limited to this origin.

## What is automated and what is not

```sh
node tests/e2e/scan-camera.mjs
```

The suite drives the real `getUserMedia` path with Chromium's
`--use-file-for-fake-video-capture` and a rendered QR, so the permission, video and decode path
is exercised in CI. It cannot confirm a real lens focuses or that a person taps "allow".

Real-phone sign-off (fill in when done; do not tick it from a desktop browser):

| Phone / OS | Browser | Date | Camera granted | QR decoded | Camera stopped | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Android | Chrome | | | | | |
| iPhone | Safari | | | | | |
| iPhone | Chrome | | | | | Safari-only fallback; note what the page says |
