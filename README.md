# Mudae Sorter

A standalone web tool for organizing a Mudae character collection and preparing commands to use in Discord.

## Features

- Paste collection data as `Name - Image URL` lines or `$mmkr-a+i-s` output (`#Rank - Name Kakera ka - URL`).
- Save named sorter collections and reopen them later; unsaved collection changes trigger a confirmation before they are replaced.
- Reorder cards by dragging them; use the drag handle on touch screens.
- Select characters to create `$divorce` and `$trade` commands.
- Set up local or online group trades with up to four participants and choose the recipient for each card.
- Generate a separate trade command for each giver-to-recipient exchange.
- See each giver's total assigned Kakera, per-recipient subtotals, and the signed Kakera difference against what each recipient gives back.
- Optionally remove selected divorced characters from the loaded collection.
- Export a `$sm` command, with split `$sm` / `$smpos` commands for long lists.
- Copy commands and preview Mudae-hosted character images.

## Getting Started

Requires Node.js 18 or newer.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to use the sorter.

## Android App

The Android app packages a static build of the sorter in a native Capacitor shell. Install Android Studio with the Android SDK and a JDK, then run:

```bash
npm install
npm run android:prepare
npm run android:open
```

In Android Studio, build or run the `android` project on an emulator or connected device. Use **Build > Build Bundle(s) / APK(s) > Build APK(s)** to create a debug APK. The sorter uses direct images from `mudae.net` and `cdn.imgchest.com`, so image loading requires an internet connection.

## Desktop App

The Electron desktop app serves the static web build locally. Run `npm run electron:dev` for development, `npm run electron:build` for the unpacked Windows app, or `npm run electron:installer` to create the Windows setup executable in `electron-installer/`.

Packaged Windows apps check GitHub Releases for updates at startup and every four hours. When an update is available, the app asks before downloading it, then offers to restart and install it. To publish an update, bump the version in `package.json`, commit and push the change to `main`, then push a matching version tag (for example, `v0.1.10`). The `Release Windows desktop app` GitHub Actions workflow builds the installer and publishes it with the update metadata. Run `npm run electron:package-release` to build those release assets locally.

Saved sorter collections use browser storage on the web and the app's user data folder in the Electron desktop app.

The auto-updater only runs in packaged desktop builds. Existing installs made before auto-updates were added must be upgraded to a release that includes the updater once manually.

### Online trade version compatibility

Everyone in an online room must use the same app version. The group-trade protocol introduced in v0.1.9 is incompatible with versions older than v0.1.9, so all participants must use v0.1.9 or later before creating or joining an online room.

## Available Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start the development server |
| `npm run build` | Build for production |
| `npm run start` | Start the production server |
| `npm run build:android` | Create the static web bundle for Android |
| `npm run android:prepare` | Build and sync web assets into the Android project |
| `npm run android:open` | Open the Android project in Android Studio |
| `npm run build:desktop` | Create the static web bundle for Electron |
| `npm run electron:dev` | Run Next.js and Electron together in development |
| `npm run electron:build` | Build the unpacked Windows Electron app |
| `npm run electron:installer` | Build the Windows NSIS setup executable |
| `npm run electron:package-release` | Build the Windows installer and auto-update metadata |
| `npm run lint` | Run ESLint |
