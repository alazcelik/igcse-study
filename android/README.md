# IGCSE Study — Android app

The app is a Trusted Web Activity: it opens https://alazcelik.github.io/igcse-study/ full screen
in Chrome, so Google sign-in, offline mode, Drive sync and the AI examiner work exactly as on
the website, and every website update reaches the app automatically.

Download: https://alazcelik.github.io/igcse-study/IGCSE-Study.apk

## Remove the address bar (one-time)

Android hides Chrome's address bar only when the website says it trusts the app. That file must
be at the root of the domain: `https://alazcelik.github.io/.well-known/assetlinks.json`.

1. On GitHub create a **public** repository named exactly `alazcelik.github.io`.
2. Add a file `.well-known/assetlinks.json` with this content:

```json
[{
  "relation": ["delegate_permission/common.handle_all_urls"],
  "target": {
    "namespace": "android_app",
    "package_name": "io.github.alazcelik.igcsestudy",
    "sha256_cert_fingerprints": ["1F:8A:EE:7B:3B:A6:B7:35:C9:32:DE:EE:2E:C3:1D:A9:EF:A5:A6:21:94:20:6A:8E:76:C0:C7:B0:70:85:A8:97"]
  }
}]
```

3. Add an empty file named `.nojekyll` at the root (so GitHub publishes the `.well-known` folder).
4. Settings → Pages → Deploy from a branch → `main` / root → Save.
5. Close and reopen the app (Android may take a few minutes to re-check).

## Building

Needs JDK 17+ and the Android SDK (platform 36). The signing key is never committed:

```bash
IGCSE_KEYSTORE=/path/release.keystore IGCSE_KEYSTORE_PASS=... gradle assembleRelease
cp app/build/outputs/apk/release/app-release.apk dist/IGCSE-Study.apk
```

Keep the same keystore for updates; Android only installs an update signed with the same key.
