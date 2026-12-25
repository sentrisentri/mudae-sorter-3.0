# Mudae Sorter

A standalone web tool for organizing a Mudae character collection and preparing commands to use in Discord.

## Features

- Paste collection data as `Name - Image URL` lines or `$mmkr-a+i-s` output (`#Rank - Name Kakera ka - URL`).
- Reorder cards by dragging them; use the drag handle on touch screens.
- Select characters to create `$divorce` and `$trade` commands.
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

Packaged Windows apps check GitHub Releases for updates at startup and every four hours. When an update is available, the app asks before downloading it, then offers to restart and install it. To publish an update, bump the version in `package.json`, commit and push the change to `main`, then push a matching version tag (for example, `v0.1.1`). The `Release Windows desktop app` GitHub Actions workflow builds and publishes the installer and update metadata. Releases can also be published locally with `GH_TOKEN` set and `npm run electron:release`.

The auto-updater only runs in packaged desktop builds. Existing installs made before auto-updates were added must be upgraded to a release that includes the updater once manually.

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
| `npm run electron:release` | Build and publish a Windows GitHub release (requires `GH_TOKEN`) |
| `npm run lint` | Run ESLint |
