# Put slip on the home screen

slip is a web app, so "installing" it means asking the phone's browser to add a shortcut that
opens in its own window and keeps working offline. There is no app store, no account and no
download bundle: the page you already trust installs itself.

Works on any HTTPS address, including `https://slip.giveabit.io/`. A `file://` copy cannot be
installed and gets no service worker — the browser will not allow it.

## Android (Chrome, Edge, Samsung Internet)

1. Open the slip address in Chrome.
2. Tap the **⋮** menu.
3. Tap **Install app** (Chrome may also show **Add to Home screen**).
4. Confirm **Install**. The slip icon appears in the app drawer and on the home screen.
5. Open it once while online so the offline copy is cached.

Chrome may show its own "Install app" banner after a couple of visits; either path is the same.

## iPhone and iPad (Safari)

1. Open the slip address in **Safari** (Chrome and Firefox on iOS cannot install home-screen web
   apps).
2. Tap **Share** (the square with an upward arrow).
3. Scroll down and tap **Add to Home Screen**.
4. Tap **Add**. The icon appears on the home screen and opens without the Safari bars.
5. Open it once while online so the offline copy is cached.

iOS does not show an install prompt and does not read the manifest's icons — it uses the
`apple-touch-icon` link in the page head.

## What the icon files are

An icon set is a contract with the launcher, not decoration. Every file here is checked for real
decoded pixel dimensions by `tests/e2e/installable.mjs`; a wrong-sized PNG fails the suite.

| File | Size | Used by | Notes |
| --- | --- | --- | --- |
| `public/favicon-32.png` | 32×32 | Browser tab | declared in `index.html` |
| `public/apple-touch-icon.png` | 180×180 | iOS home screen | opaque, no transparency |
| `public/icon-192.png` | 192×192 | Android launcher, manifest | `purpose: any` |
| `public/icon-512.png` | 512×512 | Splash / install UI, manifest | `purpose: any` |
| `public/icon-maskable-512.png` | 512×512 | Android adaptive icon | art kept inside the safe zone |
| `public/manifest.webmanifest` | — | launchers | name, short_name, display, theme, icons |
| `public/sw.js` | — | offline cache | registered only on HTTPS + secure context |

`index.html` wires the favicon, `apple-touch-icon` and manifest; `src/main.tsx` registers the
service worker on load and asks it to update on each launch, silently skipping that on `file://`.

## What installing does and does not do

- **Does:** standalone window, launcher icon, offline use of the cached page, faster start.
- **Does not:** sync books between devices, store anything on a server, or protect against
  clearing site data. The books live in this browser's storage on this phone. Use **Back up
  now** (encrypted `.slip` file) before clearing data, changing phones or uninstalling.
- Uninstalling the icon removes the shortcut; to remove the books too you clear site data in
  the browser settings. Keep a backup either way.

## Checking it yourself

```sh
npm run build
node tests/e2e/installable.mjs          # Chromium installability verdict + icon pixel checks
```

Then do the human pass on the real phones: install on one Android and one iPhone, open each once
offline (airplane mode) and confirm the Sell screen loads. On an installed app the footer shows
**check offline copy** — it reports how many files the service worker has cached (and still asks
you to try airplane mode, because only a real offline open proves it). In iPhone Safari the same
spot shows the Share → Add to Home Screen route instead, since Safari never offers an install
button. A robot can prove the manifest, the
service worker and the PNG headers; only a person can confirm the launcher accepted the icon.
