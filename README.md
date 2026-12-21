<p align="center">
  <img src="docs/images/icon.png" width="96" alt="Shotline icon">
</p>

# Shotline

![Shotline: Find the shot. Frame it. Post it.](docs/images/banner.webp)

A free, open-source AI camera for iPhone and Android that helps you frame the shot, then edits the photo for you. If you're looking for a free alternative to paid AI framing apps like Framed, this is it: no subscription, no account, your own free Gemini key.

![How it works: 1. Scan, 2. Follow the box, 3. Framed](docs/images/how-it-works.webp)

- **Framing guide.** Tap **Scan**. A vision model looks at the scene and proposes a crop: a box drawn on the preview *is* your final photo. Turn the phone until the box reaches the **+** in the middle, and Shotline zooms in until the box fills the frame. A level line helps you keep it straight.
- **AI auto-edit.** After each shot the editor opens. The model suggests slider settings (exposure, contrast, highlights, shadows, white balance, vibrance, structure, sharpening, vignette); Shotline applies them on the GPU to the full-size photo. The model never redraws your photo, so faces and details stay real. Every slider can be adjusted, and press-and-hold shows the original.
- **Social export.** Save full size, as a 4:5 post (1080×1350) or as a 9:16 story (1080×1920). Exporting at the size the apps display keeps them from recompressing your photo.

![Before and after an auto-edit](docs/images/before-after.webp)

![Export sizes: Story 1080×1920, Post 1080×1350, Full size](docs/images/export.webp)

<sub>Images above are illustrations.</sub>

It runs in **Expo Go**: no Mac, no Xcode, no build needed. AI uses **Google Gemini** with your own free API key, called directly from the phone. There is no server, no account and no tracking.

## Install on iPhone (no Mac)

iPhones only install apps signed by Apple. AltStore signs Shotline with your own free Apple ID and installs it from a Windows PC (a Mac works too).

1. Download `Shotline.ipa` from the latest [Release](https://github.com/meksenmohammedabderrahmane/Shotline/releases).
2. On the PC, install **iTunes** from Apple's website (`iTunes64Setup.exe`, not the Microsoft Store version) and **AltServer** from [altstore.io](https://altstore.io). Run AltServer as administrator.
3. Connect the iPhone by USB, unlock it, and turn on **Wi-Fi sync** for it in iTunes.
4. Click the AltServer tray icon → **Install AltStore** → your iPhone, and sign in with your Apple ID (it goes only to Apple).
5. On the iPhone: **Settings → General → VPN & Device Management** → trust your Apple ID. Then **Settings → Privacy & Security → Developer Mode** → on (the phone restarts).
6. Put `Shotline.ipa` on the phone (AirDrop, iCloud Drive or the Files app), open **AltStore → My Apps → +**, and pick it.

**iTunes doesn't show the iPhone?** Windows may be using its own photo driver for the phone instead of Apple's. Apple's driver ("Apple Mobile Device USB Composite Device") comes from Windows Update as an optional driver: Settings → Windows Update → Advanced options → Optional updates → Driver updates. Install the Apple entry, then unplug and replug the phone.

With a free Apple ID the app must be refreshed every 7 days: open AltStore and tap **Refresh All**, or let it refresh on its own while AltServer runs on the same Wi-Fi. Free Apple IDs can have 3 sideloaded apps at a time. [Sideloadly](https://sideloadly.io) also works if you prefer it.

## Install on Android

1. Download `Shotline.apk` from the latest [Release](https://github.com/meksenmohammedabderrahmane/Shotline/releases) on the phone.
2. Open it. Android asks you to allow installs from your browser or Files app the first time: allow it, go back, and tap **Install**.
3. Updates install over the old version, because every release is signed with the same key.

Only install Shotline APKs from this repository's Releases. The APK is signed with Expo's public debug key, so an APK from anywhere else could pose as a Shotline update.

The APK is for 64-bit ARM phones (practically every Android phone from the last several years).

## Run from source with Expo Go (8 steps)

1. Install [Node.js](https://nodejs.org) (current LTS) and [Git](https://git-scm.com) on your computer.
2. Install **Expo Go** on your phone (App Store or Google Play).
3. Clone the project: `git clone https://github.com/meksenmohammedabderrahmane/Shotline.git` then `cd Shotline`
4. Install dependencies: `npm install`
5. Start the dev server: `npx expo start` (if the phone can't connect, use `npx expo start --tunnel`)
6. Scan the QR code (iPhone: Camera app; Android: inside Expo Go); it opens in Expo Go.
7. Get a free Gemini API key at [Google AI Studio](https://aistudio.google.com/apikey) and paste it into the key screen Shotline shows on first launch.
8. Point at something, tap **Scan**, and follow the box.

Without a key, Shotline works as a plain camera with the editor's manual sliders.

## Privacy

When AI is on, camera frames (one small image per Scan) and the photos you edit are sent to Google. On the free tier, Google may use this data to improve its products, and human reviewers may see it; see the [Gemini API terms](https://aistudio.google.com/docs/terms). Don't scan anything private or sensitive.

Your API key is stored only on the phone, in the secure keychain (expo-secure-store). It is sent only to Google, in a request header, and never logged. Photos are saved only to your own photo library.

## Development

```sh
npm test            # unit tests (geometry, zoom, schema validation, edit params, export sizes)
npm run typecheck   # TypeScript
```

| Path | What |
| --- | --- |
| `src/config.ts` | Every tunable: Gemini model name, zoom calibration, guide tolerances |
| `src/ai/` | Gemini client, prompts, output validation, the `Analyzer` interface |
| `src/camera/` | Capture, zoom, aspect crops, gyro tracking, guide geometry |
| `src/edit/` | Edit parameters, the SkSL edit shader, export sizes, AI auto-edit |
| `src/storage/` | API key and preferences in secure storage |
| `src/ui/` | Camera, editor, key and settings screens |

The model is the single constant `GEMINI_MODEL` in `src/config.ts`. Change it there to use another Gemini model.

## Known limits

- **Photo quality.** The camera module captures at "balanced" quality (no Deep Fusion, no RAW), in Expo Go and in the IPA.
- **The IPA is unsigned.** GitHub Actions builds it (`.github/workflows/ios-ipa.yml`); AltStore or Sideloadly signs it on install. The APK is built and signed by `.github/workflows/android-apk.yml`.
- **Zoom** is calibrated for an iPhone Pro in Expo Go, from 1x to 3x. Other phones may need recalibration (`ZOOM` in `src/config.ts`; a dev-only **CAL** button helps measure).
- **Gyro tracking** drifts slowly; a guide expires after 60 seconds. If the box moves the wrong way on your phone, flip `MOTION.flipYaw` / `flipPitch` in `src/config.ts`.
- **Android** builds but is not yet tested on a device. Android doesn't tell apps how far the camera zooms, so set it once in **Settings → Camera → Max zoom**: compare Shotline's 2x with your camera app's 2x and adjust until they match (default 8x). The framing guide needs a gyroscope; on phones without one, Scan says so.
- The free Gemini tier has rate limits; Shotline waits and shows a countdown when it hits one.

## License

[MIT](LICENSE). Shotline is an independent, clean-room project. It is not affiliated with, endorsed by, or based on the code of Framed, Google, or any other camera app; other names are trademarks of their owners.
