This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- This project deliberately has **no router**. It has a camera screen plus full-screen overlays (key, settings, editor) switched by state in `App.tsx`. Do not add Expo Router.

## Shotline constraints

- Must keep running in **Expo Go** for development. Use only modules bundled in Expo Go; no packages that need a development build.
- Release builds: `.github/workflows/ios-ipa.yml` runs `expo prebuild` + `xcodebuild` on a GitHub macOS runner and produces an unsigned `Shotline.ipa` (installed with AltStore/Sideloadly). `.github/workflows/android-apk.yml` runs `expo prebuild` + Gradle on Linux and signs `Shotline.apk` with Expo's shared debug key, or with a release key when the optional `ANDROID_KEYSTORE_*` repository secrets are set. Native config goes in `app.json`, never in committed `ios/` or `android/` folders. Never commit a keystore.
- The app never ships an API key. The user's Gemini key lives in expo-secure-store; never log it, never commit it, send it only in the `x-goog-api-key` header.
- The Gemini model name is the single constant `GEMINI_MODEL` in `src/config.ts`.

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
