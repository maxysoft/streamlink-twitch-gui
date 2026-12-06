Streamlink Twitch GUI
===
[![Supported platforms][badge-platforms]][Releases] [![Latest release][badge-release]][Releases] [![Open issues][badge-issues]][Issues]

**A multi-platform [Twitch.tv][Twitch] browser for [Streamlink][Streamlink]**

Streamlink Twitch GUI is a desktop app on top of the [Streamlink][Streamlink] command line interface. You browse Twitch in the app, and streams open in the video player of your choice.

Version 3 is built on [Tauri 2][Tauri] with [SvelteKit][SvelteKit] and Rust. It replaces the NW.js app of version 2 and imports its settings, per-channel settings, search history and login on first start.

This repository is a fork of [streamlink/streamlink-twitch-gui][Upstream].

> [!WARNING]
> Version 3 was written largely with AI assistance (Claude) and reviewed by the maintainer.
> The 3.0.0-beta.1 builds have been tested by hand only on Windows 11. The Linux and macOS builds are not tested yet.

[Releases][Releases] / [Changelog][Changelog] / [Wiki][Wiki]


## Features

* Available on Windows, macOS and Linux
* Watch streams in the video player of your choice via Streamlink
* Watch multiple streams at once
* Browse streams by popularity, game, channel or team
* Access your followed streams and channels
* Filter streams by channel or broadcasting language
* Receive desktop notifications when new streams start
* Join the Twitch chat by using customizable chat applications
* Settings with many customizations and presets, also per channel
* Available in 10 languages
* Light, dark and system themes
* Customizable hotkeys
* Command line parameters for automation
* Built-in updater

Please bear in mind that you bypass any ads run by Twitch by using this software. If you want to support [Twitch][Twitch] or a single broadcaster, please consider subscribing to the broadcaster's channel.


## Changes from version 2

Version 3 is a rewrite. It keeps the features, the 10 languages, the hotkeys and the command line parameters of version 2. On first start it imports the 2.x settings, per-channel settings, search history and login.

- Uses the web view of the system (WebView2 on Windows, WebKit on macOS, WebKitGTK on Linux) instead of a bundled Chromium (NW.js). Downloads are 5 to 14 MB instead of 135 to 196 MB. The Linux AppImage brings its own WebKitGTK and is 84 MB.
- Built-in updater: the Windows installer, the Linux AppImage and the macOS app download a signed update, install it and restart. The portable zip and the tar.gz link to the release page.
- Native Apple Silicon build: the macOS download is a universal app for arm64 and x64.
- The Twitch login can be stored in the system keyring instead of the settings file.
- New interface with a new title bar and side menu, and a system theme next to the light and dark themes.
- Settings save on change, without Apply and Discard. A changed executable, custom Streamlink parameters, player arguments or a custom chat command must be confirmed in a native dialog.
- Stopping a stream also stops the player. Quitting the app always stops all streams.
- Only links to Twitch, the Streamlink docs and the project on GitHub open in the browser.

Removed: the Twitch emotes button, "Quit and keep streams" in the quit dialog, the file picker for executables (type or paste the path), the 32-bit Windows build, and the `--versioncheck` and `--logfile` parameters.

See the [changelog][Changelog] for all changes.


## Download

Get the file for your system from the [releases page][Releases]:

| System | File | Updates |
|---|---|---|
| Windows x64 | `streamlink-twitch-gui-<version>-windows-x64-setup.exe` (installer) | In the app |
| Windows x64 | `streamlink-twitch-gui-<version>-windows-x64-portable.zip` | Link to the release page |
| Linux x86_64 | `streamlink-twitch-gui-<version>-linux-x86_64.AppImage` | In the app |
| Linux x86_64 | `streamlink-twitch-gui-<version>-linux-x86_64.tar.gz` | Link to the release page |
| macOS (Apple Silicon and Intel) | `streamlink-twitch-gui-<version>-macos-universal.dmg` | In the app |

The builds are not code signed:

- Windows: SmartScreen warns on first start. Choose "More info", then "Run anyway".
- macOS: Gatekeeper blocks the app on first start. Open it once through "Open" in the Finder context menu, or allow it under System Settings, Privacy & Security.

Version 3 is in beta. Please report bugs on the [issue tracker][Issues].


## Requirements

- [Streamlink][Streamlink] must be installed. The app only launches it. See the [Streamlink install guide][Streamlink-install].
- A video player that Streamlink supports, such as [VLC][VLC] or [mpv][mpv].
- Windows: the Microsoft Edge WebView2 runtime. Windows 11 includes it, and the installer downloads it when it is missing.
- Linux, `.tar.gz` only: WebKitGTK 4.1 (`webkit2gtk-4.1` on Arch, `libwebkit2gtk-4.1-0` on Debian and Ubuntu) and libayatana-appindicator3 (`libayatana-appindicator` on Arch, `libayatana-appindicator3-1` on Debian and Ubuntu) for the tray icon.

The upstream [wiki][Wiki] has installation and configuration guides. They were written for version 2, so some details differ.


## Build

With Docker, nothing else is needed on the host:

```bash
git clone https://github.com/maxysoft/streamlink-twitch-gui.git
cd streamlink-twitch-gui
scripts/tauri.sh
```

This runs all checks and tests in the toolchain container.

Without Docker, install Rust 1.94 or newer, Node.js 26 or newer and the [Tauri prerequisites][Tauri-prerequisites] for your system, then:

```bash
npm ci
npm run tauri dev
npm run tauri build -- --no-bundle
```

The release binary is `src-tauri/target/release/streamlink-twitch-gui`. See [CONTRIBUTING.md][Contributing] for the container details, tests and release builds.


## Contribute

Every contribution is welcome. Please read [CONTRIBUTING.md][Contributing] first.

Translations are a good way to help. Each language is one JSON file in `src/lib/i18n/locales/`.


## License and credits

Streamlink Twitch GUI is released under the [MIT License][License].

The app was created by Sebastian Meyer ([@bastimeyer][Author]) and is developed upstream at [streamlink/streamlink-twitch-gui][Upstream]. If you find the app useful, please consider [supporting him][Support].


  [Releases]: https://github.com/maxysoft/streamlink-twitch-gui/releases "Streamlink Twitch GUI releases"
  [Issues]: https://github.com/maxysoft/streamlink-twitch-gui/issues "Streamlink Twitch GUI issues"
  [Upstream]: https://github.com/streamlink/streamlink-twitch-gui "Upstream repository"
  [Wiki]: https://github.com/streamlink/streamlink-twitch-gui/wiki "Streamlink Twitch GUI wiki"
  [Support]: https://github.com/streamlink/streamlink-twitch-gui#%EF%B8%8F-support
  [Author]: https://github.com/bastimeyer
  [Contributing]: CONTRIBUTING.md
  [Changelog]: CHANGELOG.md
  [License]: LICENSE
  [Streamlink]: https://streamlink.github.io/ "Streamlink"
  [Streamlink-install]: https://streamlink.github.io/install.html "Streamlink installation"
  [Twitch]: https://twitch.tv "Twitch.tv"
  [Tauri]: https://tauri.app "Tauri"
  [Tauri-prerequisites]: https://tauri.app/start/prerequisites/ "Tauri prerequisites"
  [SvelteKit]: https://svelte.dev/docs/kit "SvelteKit"
  [VLC]: https://www.videolan.org/vlc/ "VLC media player"
  [mpv]: https://mpv.io "mpv"
  [badge-platforms]: https://img.shields.io/badge/platform-win%20%7C%20mac%20%7C%20linux-green.svg?style=flat-square "Supported platforms"
  [badge-release]: https://img.shields.io/github/v/release/maxysoft/streamlink-twitch-gui.svg?include_prereleases&style=flat-square "Latest release"
  [badge-issues]: https://img.shields.io/github/issues/maxysoft/streamlink-twitch-gui.svg?style=flat-square "Open issues"
