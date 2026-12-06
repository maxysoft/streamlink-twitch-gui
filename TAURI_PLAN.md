# Migration plan: NW.js to Tauri 2

Status 2026-12-06. Baseline `7bea74ba`, version 2.7.3, NW.js 0.121.0, Ember 3.7.1. Target release: **3.0.0** (major: new settings storage, dropped build targets and providers).

## Decisions

| Topic | Decision | Decided by |
|---|---|---|
| Web engine | OS webviews on Tauri 2 (WebView2 on Windows, WebKit on macOS, WebKitGTK on Linux) | user |
| Delivery | One rewrite on a branch, shipped once at feature parity | user (Astra single rewrite 0.90; Jev leaned two-step 0.66 with low confidence) |
| Existing user data | Automatic import of the NW.js localStorage on first start | user |
| Scope | Drop Growl, drop 32-bit Windows, add the Tauri auto-updater. Portable archives stay. | user |
| UI framework | Svelte 5 + SvelteKit (static SPA) + TypeScript | Jev 0.81 (Ember 7 0.17) |
| System code | Typed Rust commands; the webview gets no generic spawn, fs or shell access | Jev 1.0 |
| Settings storage | `settings.json` through two own Rust commands and the atomic writer of `launch.json`. `tauri-plugin-store` dropped: its JS API resolves any page path against AppData (so the page could reach `launch.json`) and saves with a plain `fs::write` | Jev 0.93 (was plugin, Jev 1.0) |
| Notifications | Official notification plugin, click through `onAction` | Jev 1.0 |
| Twitch login | Implicit grant on `http://localhost:65432/redirect` (unchanged), served by an own loopback listener in Rust (`tauri-plugin-oauth` failed phase 0 review) | Jev 0.80; listener Jev 0.86 |
| Styles | Plain modern CSS, component-scoped. Less and Bootstrap 3 go. | Jev 0.95 |
| Package manager | npm | Jev 0.54, Astra 0.74 |
| End-to-end tests | Small smoke suite (`tauri-driver` on Linux, msedgedriver attached to WebView2 on Windows) with an own WebDriver client over `fetch` and `node:test`, no WebdriverIO | Astra 0.85, Jev 0.56; client Jev 1.0 (phase 4) |
| Launch command line | Built in Rust from `launch.json`, which only Rust reads and writes. The page sends the channel, the quality and Twitch metadata for the player title. | user (phase 1 review carry-over) |
| Risky launch settings | Executables, custom Streamlink parameters, player arguments and custom chat arguments change only after a native OS confirm dialog | user |
| Twitch token storage | The user chooses: settings file (default) or OS keyring | user |
| Twitch client and token | Stay in the page, as in 2.x; CSP and no raw HTML are the mitigations | user (phase 3 start) |
| Corrupt settings backup | `settings.json.corrupt` stays as is; logout revokes the token | user (phase 3 start) |
| Updater | Own Rust commands, no updater permission for the page. Manifests on a permanent pre-release `updater`: `latest.json` (full releases) and `beta.json` (all); pre-release builds read `beta.json` | Jev 1.0; channel Astra 0.99 and user over Jev 0.6 (phase 4) |
| Updater signing key | Made in Docker into the ignored `.secrets/`; the maintainer stores it as secrets of the GitHub environment `release`, keeps an offline copy and deletes the folder | user (phase 4) |
| Releases | A tag builds a draft release; the maintainer publishes it. Linux ships AppImage and tar.gz only (no deb, rpm, Flatpak). The Windows portable zip is marked by a file `portable` next to the exe | user; marker Jev 0.66, Astra 0.95 (phase 4) |
| Identifier | `io.github.maxysoft.streamlink-twitch-gui` stays | user (phase 4) |
| Lint | No ESLint: svelte-check with warnings as errors, clippy, fmt, actionlint and shellcheck | Jev 0.16 against adding it (phase 4) |
| External links | Allowlist: `www.twitch.tv`, `id.twitch.tv`, `streamlink.github.io`, the project on GitHub (`maxysoft` and `streamlink`). All other links show as plain text | user (phase 3 start) |

## Can the app keep Chromium?

- **Windows:** yes, without extra work. WebView2 is Chromium (Edge), updated by Microsoft and preinstalled on Windows 10 (April 2018 or newer) and 11.
- **Linux and macOS:** only through the CEF runtime, which exists only in Tauri 3 (`3.0.0-alpha.6`, `tauri-runtime-cef` `3.0.0-alpha.7`, Nov 2026). It is alpha, its APIs still change, it makes each download several hundred MB larger, and it has an open Linux keyboard-focus bug (tauri#16351). That removes Tauri's size advantage, so if Chromium everywhere were required, Electron would be the mature choice.
- **Chosen:** OS webviews now. The app stays runtime-neutral: no WebKit-only or Chromium-only APIs, no direct `wry` use. Then it can switch to CEF later by adding one dependency, once Tauri 3 is stable.
- **Trigger to re-check CEF:** Tauri 3 stable, or a WebKitGTK issue that blocks Linux users and has no workaround.

Known WebKitGTK problems to test in phase 0: blank window on NVIDIA and under Xvfb (`WEBKIT_DISABLE_COMPOSITING_MODE=1` workaround, tauri#15936), touchpad scrolling 2-3x slower (wry#1948), blur on Wayland resize (wry#1727). The app plays no video in the webview, so codec gaps do not matter.

## Target stack

Versions are the latest stable on 2026-12-06. Pin exact versions at the start of phase 0 and update them in a separate commit before release.

| Part | Choice |
|---|---|
| Shell | `tauri` 2.13.0, `@tauri-apps/api` and `@tauri-apps/cli` 2.13.0. Rust MSRV 1.94 (needed by `tauri-plugin-dialog` 2.9.0), built with stable Rust 1.100. |
| Tauri plugins | `single-instance` 2.5.5, `window-state` 2.5.1, `log` 2.10.2, `opener` 2.7.3, `clipboard-manager` 2.5.0, `dialog` 2.9.0, `notification` 2.8.1 (patched copy, see phase 1 results), `updater` 2.14.1, `process` 2.4.0 (relaunch after update). Tray and menus come from Tauri core (`tray-icon` feature). |
| Not used | `shell` and `fs` plugins (too broad for a webview that renders Twitch content), `http` plugin (only as a fallback if a Twitch endpoint blocks CORS, see phase 0). |
| Rust crates | `tokio` (through Tauri) for processes, `serde`, `clap` for the command line, `which` for PATH lookup, a pure-Rust LevelDB reader for the data import (`rusty-leveldb` 4.0.2, maintained; it pulls `fs2`, which is unmaintained). |
| UI | Svelte 5.60, SvelteKit 3.5 with `adapter-static` 4.0 (SPA fallback, `ssr = false`), Vite 8.4, TypeScript 6.0.3 (`svelte-check` 4.7.9 accepts only TypeScript 5 and 6). SvelteKit 3 reads its config from `sveltekit({...})` in `vite.config.ts` (no `svelte.config.js`), `tsconfig.json` extends `$app/tsconfig`, and the `$lib` alias is gone (`#lib` through `package.json` `imports`, or an explicit alias). |
| i18n | `intl-messageformat` (FormatJS, the library inside ember-intl), so all 10 locales and their ICU messages are kept. The YAML files are converted once to JSON. |
| Assets | `flag-icons` stays. Font Awesome 4.7 font is replaced by current Font Awesome Free SVG icons, imported per icon. `roboto-fontface` 0.10 is replaced by `@fontsource/roboto`. |
| Tests | `cargo test` for Rust, Vitest for UI logic and components, `node:test` for the release scripts, a `tauri-driver` smoke test. |
| Lint | `svelte-check --fail-on-warnings`, `cargo clippy`, `cargo fmt --check`, actionlint, shellcheck. |

Removed completely: `ember-source`, `ember-data`, `ember-data-model-fragments`, the forked `ember-localstorage-adapter`, `ember-intl`, `ember-fetch`, `ember-inflector`, `ember-qunit`, `@ember/test-helpers`, `bootstrap`, `font-awesome`, `roboto-fontface`, `growly`, `snoretoast`, `minimist`, Grunt and all its plugins, webpack and all loaders, Babel 7 and the Babel 6 plugins, `inject-loader`, `chrome-remote-interface`, the `nw-builder` fork, Less, Yarn classic and the 48 `resolutions`.

## Architecture

### Repository layout on the `tauri` branch

- `src/` SvelteKit app, `src-tauri/` Rust crate, `static/` icons and fonts. These are Tauri's default paths.
- `legacy/` holds the old NW.js app (moved with `git mv` in the first branch commit) as the reference while porting. It is deleted in the cutover commit. `master` keeps the NW.js app for 2.7.x patch releases until 3.0.0 ships.
- Version: `package.json` is the single source. `tauri.conf.json` reads it (`"version": "../package.json"`). `scripts/check-version.sh` also compares `src-tauri/Cargo.toml` and `CHANGELOG.md`, and warns on mismatch.

### Rust commands (the only bridge to the system)

| Command / event | Replaces | Notes |
|---|---|---|
| `launch_settings_get()`, `launch_settings_set(settings)` | settings model `streaming`, `chat` | Safe fields only (numbers, booleans, enums, presets), range-checked, unknown keys rejected. Risky values from the page are ignored. |
| `launch_settings_set_risky(field, value) -> saved \| cancelled` | same | Native confirm dialog showing the full value with invisible characters escaped. One dialog at a time, refused for 3 s after a Cancel. |
| `launch_stream(id, request)`, `kill_stream(id)`, events `stream:output`, `stream:exit` | `services/streaming/**`, `utils/parameters/**`, `utils/node/fs/which*.js` | Provider, player and Python interpreter lookup, `--version` check (cached until a settings change or a failure), arguments as `--opt=value` with URL and quality after `--`, player-args substitution as in 2.7.1. Process group (Unix) or job object (Windows), SIGTERM then SIGKILL after 5 s. Output lines capped at 4 KiB and 100 per second. `stream:exit` carries the classified error. |
| `launch_chat(request)` | `services/chat/**` | Arguments built in Rust per provider. The browser provider goes through `opener`. |
| `launch_setup_check()` | provider and player resolve | Resolved paths and the Streamlink version, for the settings page. |
| `download_icon(url) -> path`, `clear_icons()` | `services/notification/icons.js`, `utils/node/fs/download.js`, `clearfolder.js` | https on `static-cdn.jtvnw.net` only, no redirects, no query or fragment, 1 MiB, 10 s, 4 downloads at a time. Connection errors, timeouts, HTTP 5xx and 429 are retried twice, after 1 s and 2 s; the error names the full cause chain. `clear_icons` removes files older than 7 days. |
| `start_login(state)`, `cancel_login()`, event `login:redirect` | `utils/node/http/HttpServer.js`, auth service server part | Own listener on `127.0.0.1` and `::1` port 65432. The page POSTs the fragment to `/token`; the `state` must match. 5 s per request, 8 KiB head, 4 KiB body, 32 connections, 10 min overall (`url: null` on timeout). |
| `import_legacy_data() -> Option<LegacyData>` | none (new) | See "User data import". Also writes the 2.x streaming and chat settings to `launch.json` if it does not exist yet. |
| `token_keyring_get()`, `token_keyring_set(token)`, `token_keyring_delete()` | none (new) | Keyring backend of the token setting. |
| `settings_load() -> Option<object>`, `settings_save(object)` | localStorage, ember-data adapter | `app_config_dir()/settings.json`, no path from the page. Object only, 1 MiB cap, atomic write (temp file, fsync, rename, 0600) under its own lock. Corrupt file: copied to `settings.json.corrupt`, then loads as `{}`. Read error: `Err`, the page disables saves for the session and shows a banner. |
| `get_cli_args()`, `show_window()`, `set_gui_integration(integration, closeToTray, minimizeToTray)`, `set_tray_items(items)`, events `tray:action`, `menu:action` | `nwjs/**` | See "Window, tray and menus" below. |
| event `cli:args` | `App.on("open")`, `nwjs/argv.js` | `single-instance` forwards the second instance's argv. `clap` parses both launches with the same flags (`--tray`, `--min`, `--max`, `--reset-window`, `--loglevel`, `--theme`, `--launch`, `--goto`). `--versioncheck` and `--logfile` go away (the updater and log plugin replace them). |

Window, tray and menus are handled in Rust at startup plus the JS window API:

- `decorations: false`, `visible: false` until the first render (or never with `--tray`), min size 960x540, custom title bar with `data-tauri-drag-region`.
- `window-state` replaces the custom position, size and multi-screen code (`init/instance-initializers/nwjs/window.js`, `nwjs/Window/reset.js`, `nwjs/Screen.js`). Phase 0 checks that it moves an off-screen window back to a visible monitor. If not, keep the `isWindowOnScreen` check using `availableMonitors()`.
- Tray: show/hide toggle, quit, and the dynamic notification items. The taskbar/tray/both setting maps to `setSkipTaskbar` and close-to-tray.
- Context menus (copy, copy link, open link) use the Tauri `Menu` JS API with `popup()`.
- The macOS menu bar keeps "Preferences" and "Refresh".

### Capabilities and CSP

- One capability for the main window: the commands above, `core:window` and `core:tray` subsets, and only the plugin permissions that are used. No shell, fs or http permissions.
- CSP: `connect-src` for `api.twitch.tv` and `id.twitch.tv`, `img-src` for the Twitch image CDN, no `unsafe-inline` scripts. All links to external sites go through `opener`.

### UI

- One SvelteKit route per current route (38 routes in 13 groups: about, application, channel, error, games, index, loading, search, settings, streams, team, user, watching).
- `src/lib/twitch/`: a typed Helix client in place of ember-data's 18 models, 17 adapters and 21 serializers: `fetch` with `Client-ID` and `Bearer`, a 10 s timeout, `cache: "no-cache"`, batching of at most 100 ids per request. Plain objects, no model layer.
- `src/lib/settings/`: one typed settings object with defaults, saved through `settings_load`/`settings_save` (see phase 2 results). Model fragments become nested objects.
- `src/lib/i18n/`: locale JSON, `intl-messageformat`, the same keys as today.
- Themes from `src/config/themes.json` become CSS custom properties.
- Hotkeys stay in-app (no global shortcuts were used). `navigator.keyboard.getLayoutMap()` does not exist in WebKit, so fall back to `event.key` when it is missing.
- Notifications: one provider (the plugin). The three click actions (none, followed list, stream) keep working through `onAction` with action id `tap`. The snoretoast, Growl, Win7 "rich" and `chrome.notifications` providers are deleted.
- Version check: the updater replaces the GitHub releases query and the `versioncheck` model. Portable builds cannot self-update, so they only show the notice with a link to the release page.

## User data import

Today all settings and the Twitch token are in NW.js's Chromium localStorage: keys `auth`, `channelsettings`, `search`, `settings`, `versioncheck`, `window`, plus the old single key `app`.

1. On first start (no `settings.json` yet), `import_legacy_data` looks for the NW.js profile. Paths are checked on real 2.7.x installs in phase 0: expected `~/.config/streamlink-twitch-gui` (Linux), `%LOCALAPPDATA%\streamlink-twitch-gui\User Data` (Windows), `~/Library/Application Support/streamlink-twitch-gui` (macOS), each with `Default/Local Storage/leveldb`.
2. It copies the LevelDB directory to a temporary dir and reads only the copy. The NW.js profile is never changed, so the old version still works.
3. It reads the keys of the app origin and decodes the values (prefix byte `0` = UTF-16LE, `1` = Latin-1), then returns the raw JSON strings.
4. TypeScript runs the existing migrations (ported from `init/initializers/localstorage/namespaces.js` and `settings.js`), maps them to the new settings schema, writes the store and sets `importedFrom: "nwjs-<version>"`. The `window` namespace is dropped (`window-state` starts fresh).
5. The token is kept only if `id.twitch.tv/oauth2/validate` accepts it. Otherwise the user signs in again.
6. Any read error is logged and leads to a fresh start, never to a crash.

Test with a LevelDB fixture taken from a real 2.7.3 profile (with a fake token), plus a profile from an older 2.x version.

## Phases

Rough effort for one developer: 10-16 weeks.

### Phase 0: spike and go/no-go (1-2 weeks)

On the `tauri` branch, scaffold with `create-tauri-app` 4.7.5 (Svelte, TypeScript), switch to SvelteKit, and add a Docker image for the Linux build and tests (Rust, Node 26, `libwebkit2gtk-4.1-dev`, Xvfb, `tauri-driver`, `WebKitWebDriver`, all pinned). Prove each item on real desktops. If an item fails, record a fallback:

| Check | Fallback |
|---|---|
| Frameless window: drag, resize, maximize on Windows 11, macOS, Linux X11 and Wayland, NVIDIA included | macOS: native traffic lights through `titleBarStyle: "Overlay"` |
| Tray, close-to-tray, skip-taskbar on all three OSes | none needed on Windows and macOS. Linux tray depends on the desktop's StatusNotifier support, the same as today. |
| Notification click opens the stream on all three OSes (plugin 2.8.1) | Own Rust code on `notify-rust`, Linux only if needed |
| Login: implicit grant through `tauri-plugin-oauth` on port 65432, token from the URL fragment | Own small redirect handler on a tokio `TcpListener` |
| CORS from `tauri://localhost` and `http://tauri.localhost` for Helix, `oauth2/validate`, `oauth2/revoke` | `http` plugin with scope limited to the failing host |
| `launch_stream` with a real Streamlink and player, output events, kill | none |
| LevelDB import from real NW.js profiles on all three OSes | Bridge release (2.8.x writes an export file) |
| `window-state` restores onto a visible monitor after the monitor is unplugged | Keep the on-screen check |
| Updater end-to-end with a test release on a test repo | none, required |
| `svelte-check` with TypeScript 7 | TypeScript 6.x |

### Phase 0 results (2026-12-06)

The spike is in `src/lib/spike/` (one test page) and `src-tauri/src/` (`stream.rs`, `login.rs`, `legacy.rs`, tray and close-to-tray in `lib.rs`), version 3.0.0-alpha.0. Linux builds and tests run in Docker (`scripts/tauri.sh`). Windows and macOS builds come from the manual "Tauri" workflow. The desktop checks still need to be done by hand on real machines.

| Check | Result |
|---|---|
| CORS | Passed on the server side. Helix, `oauth2/validate` and `oauth2/revoke` answer `access-control-allow-origin: *` for both origins, and the preflight allows `Authorization, Client-Id`. No `http` plugin needed. The spike page has a probe to confirm inside the webviews. |
| `svelte-check` with TypeScript 7 | Failed. `svelte-check` 4.7.9 accepts TypeScript 5 and 6 only, and SvelteKit 3.5 wants 7.1 or newer (latest is 7.0.2). Fallback taken: TypeScript 6.0.3. |
| Login through `tauri-plugin-oauth` | Failed in review. The fragment does arrive (the plugin injects a `fetch("/cb")` with the full URL), but any web page can stop the listener (`/exit`) or use up its single callback, and an idle connection blocks it. Fallback taken: an own listener (`login.rs`). Still to do: a real Twitch login on each OS. |
| Notification click | Plugin 2.8.1 reports a click as action `tap` to JS `onAction` on all three OSes, but only if a listener exists before the notification is shown. Windows reports it only while the toast is on screen, Linux needs a notification server with the `default` action. Still to do: a real click on each OS. |
| Frameless window, Linux under Xvfb | Renders with `WEBKIT_DISABLE_COMPOSITING_MODE=1`. Still to do: drag, resize and maximize on Windows 11, macOS, X11 and Wayland, NVIDIA included. |
| `launch_stream`, kill | `cargo test` with a fake Streamlink script covers output order, exit code and kill. Unix kill sends SIGTERM, then SIGKILL after 5 s. Windows kills the process tree with `taskkill /T /F`, but this code was never compiled. Still to do: a real Streamlink and player on each OS. |
| LevelDB import | `cargo test` covers the decoding against a database written in the Chromium format. Still to do: real 2.x profiles on each OS. Set `STGUI_LEGACY_PROFILE` to point the spike at a profile in an unusual place. |
| Tray, close to tray, skip taskbar | Implemented. Still to do on each OS. On Linux a tray icon is created even without a StatusNotifier host, so the app cannot tell that the icon is invisible (same as the NW.js app). |
| `window-state` after unplugging a monitor | Plugin wired. Still to do. |
| Updater | Deferred until a test repository exists (Jev 0.68, Astra 0.80). The plugin fails at startup without a public key, so it is not wired yet. |

Carried over to phase 1 from the spike reviews:

- `launch_stream` takes any executable and arguments from the page, which breaks the rule that the page cannot run programs (MEDIUM). Rust must build the command from stored settings, and changing an executable path must not be possible through a plain settings write from the page.
- Cap line length in the output reader and treat a lone `\r` as a line end.
- Make the temporary LevelDB copy owner-only. Once real profiles show the NW.js origin, accept `auth` only from that origin.
- On app exit, wait for streams to end after SIGTERM, then SIGKILL them, and use a process group so the player stops too.
- Windows: call `taskkill` by its full path and not from a tokio worker thread. Make the tests compile on Windows (`libc::SIGTERM` is used outside `cfg(unix)`).
- Run the LevelDB import through `spawn_blocking`. Emit `stream:exit` before removing the id. Wait 1 s for output after exit, as the NW.js app does (now 500 ms).
- On the page: allow killing any running stream, not only the last one.
- Login listener: send the token to `/token` in a POST body rather than the URL, set an overall login timeout, and stop accepting while 32 connections are open. A restart within milliseconds of a cancel could find the port still bound, but this did not reproduce on Linux.


### Phase 1: Rust backend (2-3 weeks)

- All commands and events from the table above, `clap` CLI, single instance, tray, window, log plugin (log dir from Tauri), import module.
- Port the logic covered by the current Node-mocking tests to `cargo test`: provider and player resolution, Python-script interpreter search, launch error parsing (`launch/parse-error.js`), process lifecycle, import decoding.
- A fake Streamlink executable as a test fixture: prints known output and exits with a chosen code.

### Phase 1 results (2026-12-06)

Version 3.0.0-alpha.1. Two builders, each reviewed by two readers (Opus and Fable) plus an Astra security pass; 25 findings fixed, see `.audit/AUDIT.md` round 18. 96 Rust tests (13 before), clippy, fmt and svelte-check clean in Docker. Nothing ran on a real desktop yet.

Backend reference:

- `launch.json` in `app_config_dir()`: pretty JSON, mode 0600, temp file, fsync and rename under one lock. Its shape follows the 2.x `streaming` and `chat` settings. A corrupt file reads as defaults but is never overwritten by a save.
- Confirm dialog: warning style, OK/Cancel, modal to the main window, titled "Confirm a launch setting". No dialog when the value is unchanged. Chat arguments with `{token}`, and Chatty executables, warn that the token is visible on the command line.
- Command line: `--tray` (`--hide`, `--hidden`), `--min` (`--minimize`, `--minimized`), `--max` (`--maximize`, `--maximized`), `--reset-window`, `--loglevel` (`-l`: none, error, warn, info, debug, trace), `--theme`, `--launch`, `--goto`. Unknown arguments are dropped and a bad one does not swallow the rest; the last value wins. `--help` and `--version` print nothing in a Windows GUI build.
- Logs go to Tauri's `app_log_dir`. The first line names the version and the log dir.
- Icon cache: `app_cache_dir()/icons/<SipHash of the URL>.<ext>`.
- Keyring entry: service `streamlink-twitch-gui`, user `twitch-access-token`. Pure-Rust backends (Secret Service over zbus, Windows Credential Manager, macOS Keychain). Without a Secret Service the commands return an error; a Secret Service started later needs an app restart.
- Window: hidden until the page calls `show_window()` (never with `--tray` until the tray is used). `--reset-window` skips the `window-state` restore. Without a tray (no appindicator library on Linux) the window is shown instead.
- Signals: SIGTERM, SIGINT and SIGHUP run the normal exit, which stops streams. A second signal does not force the exit.

Open items:

- Windows and macOS builds compile (manual "Tauri" workflow, run 47672611493 on `3863d6ee`), including the job object, the `taskkill` fallback, the chat spawn flags, the macOS menu and `Reopen`. The Rust tests run on Linux only, so the Windows test code is still not compiled, and none of this code has run on Windows or macOS.
- Chatty receives the token as `-token` on the command line (as in 2.x; the only way Chatty takes it). Other local users can read it. Kept with a warning in the confirm dialog; dropping Chatty login is a product decision.
- Deferred LOW items: no rate limit on `launch_chat` and `launch_setup_check`; `shutdown()` does not abort launches still resolving; a kill during the 1 s output grace after Streamlink exits is not escalated; a SIGKILL or crash of the app leaves stream groups running on Unix (no `PR_SET_PDEATHSIG`); the import does not yet accept `auth` only from the NW.js origin (needs real profiles).
- The keyring, the icon download over TLS, the dialogs, the tray and the real Streamlink launch still need the manual checks on each OS from phase 0.

Alpha 1 test on Windows (3.0.0-alpha.2):

- The notification icon never showed on Windows. Plugin 2.8.1 passes the icon to notify-rust `icon()`, which the notify-rust Windows and macOS backends ignore; they only show `image_path()`. Fix (Jev 0.98, over an own notification command that would lose the `onAction` click): `src-tauri/patches/tauri-plugin-notification` is a verbatim copy of the 2.8.1 crate, used through `[patch.crates-io]`, with one change in `src/desktop.rs`: on Windows and macOS an icon is also set as `image_path`. On Windows it shows as the toast's inline image, on macOS on the right of the banner.
- Second change in the same file, Linux and the BSDs only: `track()` escapes `&`, `<` and `>` in the body (`escape_markup`) unless the notification server answers `GetCapabilities` without `body-markup`. Stream titles come from Twitch, and servers with that capability (KDE, Xfce, dunst, GNOME) would otherwise render links and images from them. The summary is plain text by specification and stays as it is.
- Upgrading the plugin: copy the new crate source over the patch folder (`.cargo-ok` excluded) and reapply both changes, or drop the patch once upstream sets `image_path`. If the version in `Cargo.toml` no longer matches the copy, cargo warns and silently uses the unpatched plugin. The path dependency has no registry source in `Cargo.lock`, so `osv-scanner` no longer checks the plugin.
- `download_icon` failed on Windows with `error sending request for url (...)` and no cause. The error now carries the cause chain (DNS, TCP, TLS) and transient failures are retried. The two webview probes on the test page stay single attempts (Jev 0.86): they test whether the webview reaches Twitch, and the button is the retry.
- The title bar showed "phase 0 spike"; it now shows the version from `package.json`.

### Phase 2: UI foundation (1-2 weeks)

- App shell: title bar, navigation, modals, themes, i18n, settings store and schema, Twitch client, login and logout, hotkey service, `cli:args` handling (`--goto`, `--launch`).
- Vitest for the Twitch client and the settings migrations of the non-launch settings.
- Call `import_legacy_data` before the first launch settings write, or the 2.x launch settings import is skipped (it only runs while `launch.json` does not exist).
- Act on `cli:args` `--launch` and `--goto` only with the advanced and external commands settings on, as 2.x did, and check `--goto` against the routes.
- Handle `stream:exit` arriving before `launch_stream` resolves. A quality change is kill, wait for `stream:exit`, launch.
- Before wiring `tauri-plugin-store`, check that the page cannot reach `launch.json` through it.
- Call `show_window()` after the first render.

### Phase 2 results (2026-12-06)

Version 3.0.0-alpha.3. Two Fable builders (data layer with Rust, UI shell), each reviewed by Opus and Fable, Astra security passes, two fix rounds; see `.audit/AUDIT.md` round 20. 80 Vitest tests (12 files), 108 Rust tests, svelte-check, clippy and fmt clean in Docker. Nothing ran in a real window yet.

UI reference:

- Routes: one SvelteKit page per 2.x Ember route, paths kept (camelCase included) so `--goto` accepts 2.x route names (`settings.gui`) and paths (`/settings/gui`) through `resolveRoute` in `src/lib/routes.ts`. Sections ported in phase 3 show a placeholder. `/` redirects to the homepage setting.
- Design: new visual design (user decision), plain CSS custom properties in `src/app.css`, `html[data-theme=light|dark]`, `system` follows `prefers-color-scheme` live. An invalid `--theme` is ignored, as in 2.x. Roboto 400/500 from `@fontsource/roboto`; `build.assetsInlineLimit: 0` keeps fonts out of `data:` URIs (CSP `font-src` falls back to `'self'`).
- i18n: `src/lib/i18n/locales/<lang>.json`, converted once from the 2.x YAML with `js-yaml` (top-level key = former file name, values identical). `en` is bundled, the other 9 load lazily. `language: auto` matches `navigator.languages`. New strings live under `tauri` in `en.json` only. `t()` returns plain text: the 5 2.x strings with HTML (`modal.debug.body`, `modal.firstrun.body`, `routes.about.donation.text`, `settings.main.advanced.description`, `settings.hotkeys.navigation.notes`) need a rich-text renderer in phase 3, never `{@html}`.
- Modals: native `<dialog>` stack in `src/lib/modal/` (`openModal`, `closeModal`, `confirmModal`); modals stay open across route changes. Hotkeys: port of 2.x `hotkey.js` in `src/lib/hotkeys/`, only the `navigation` and modal close namespaces are registered so far.
- Startup (`src/lib/startup.ts`): `settings_load`, then on first start `import_legacy_data` before any `launch_settings_set*`; `cli:args` listener before `get_cli_args`. First-launch arguments act ungated; second-launch `--goto` and `--launch` need `advanced` and `gui.externalcommands` (2.x `instance-initializer.js`). The window is shown after the first render in the saved language, on every path. Session restore and `--launch` run after the window is shown.
- `settings.json`: `{version: 1, importedFrom?, settings, auth: {storage, token}, channels, search}`. `importedFrom` is `nwjs-<version>` from the 2.x `versioncheck` key, or `nwjs`. The 2.x single `app` key is unwrapped, and one origin is picked (the one with `settings.records[1]`), in TypeScript and in the Rust launch import. A failed import saves nothing at startup, so the next start retries it; once the user changes anything, `settings.json` exists and the import is not retried.
- Auth (`src/lib/auth/`): random `state`, token from `login:redirect` checked against it, validated (client id and all scopes), never logged. An epoch counter drops results of logins and restores that were cancelled or logged out (best-effort revoke of the dropped token). Credential writes run on one promise chain; switching storage reads the token from the current store and writes the new store first. A Helix 401 logs out.
- Twitch client (`src/lib/twitch/client.ts`): Helix with `Client-ID` and Bearer, 10 s timeout, `cache: "no-cache"`, 100 ids per request, cursor pagination that also stops on an empty page, typed `TwitchError` for HTTP, network, timeout and invalid answers.
- Streaming state (`src/lib/streaming/`): listeners registered before `launch_stream`, so an early `stream:exit` is kept; a quality change kills, waits for its own exit, relaunches, and a second change in flight is refused.

Open items:

- Token in the page and the token in `settings.json.corrupt`: decided by the user at the start of phase 3 (see "Decisions").
- Deferred LOW: no hourly token re-validation (2.x `validate-interval`); a logout while the startup restore reads the keyring deletes but does not revoke that token; hotkey tooltips are not reactive to user overrides; `zh-HK`/`zh-Hant` resolve to `zh-cn`; any Helix 401 deletes the token, also for a missing scope; double-failure keyring cleanup cases.
- Not run in a real window: layout, themes, dialog focus, hotkeys and the read-error banner are checked only by svelte-check, unit tests and the build.

### Phase 3: routes (4-6 weeks)

Port in this order, each group with Vitest tests and a parity checklist against `legacy/`:

1. Lists: index/featured, streams, games, channels, search, followed, team.
2. Channel page and per-channel settings.
3. Settings pages: gui, streaming (provider, player, quality), streams, chat, notification, languages, hotkeys, channels.
4. Watching list, notifications and tray items, about, user pages.

### Phase 3 results (2026-12-06)

Version 3.0.0-alpha.4. Three Fable builders in parallel (lists, settings, services), then a fourth (channel and watching) on the merged tree. Each unit reviewed by Opus and Fable, one Opus arbiter round, two Astra security passes, Jev for severity and fix-now, one fix round by fresh Fable fixers; see `.audit/AUDIT.md` round 21. 223 Vitest tests (31 files), 108 Rust tests plus 7 tests of the patched notification plugin, svelte-check, clippy and fmt clean in Docker. Nothing ran in a real window yet.

UI reference:

- `src/lib/links.ts` and the opener scope in `src-tauri/capabilities/default.json` hold the same allowlist; change both together. `src/lib/ui/ExternalLink.svelte` renders other links as plain text.
- `src/lib/twitch/client.ts`: all Helix endpoints; `paginate` stops after 10 pages. Any 401 still logs out, so a new endpoint must fit the scopes in `src/config/twitch.json`.
- `src/lib/content/`: list items, `ContentList` with infinite scroll (`pager.ts` drops repeated ids), quick buttons, context menu. Route data comes from `load()` through `whenLoggedIn`, which returns `null` until the login is restored; the root layout re-runs all loads on every login change.
- `src/lib/streaming/start.ts`: `startStream` and the other stream actions, used by the lists, the channel and watching pages, notifications and `--launch`. One process per channel; quality changes run one at a time.
- `src/lib/settings/`: settings save on change. Launch settings go through `launch.svelte.ts`: one shared state replaced by the answer from Rust, risky fields one at a time, and a page with an unapplied risky value asks before leaving. The `advanced` flag reaches `launch.json` only from the toggle on the main page (and from the 2.x import in Rust).
- `src/lib/notifications/`: 2.x polling rules (first poll silent, fail counts, intervals), tray items and click actions. On Linux the patched notification plugin escapes markup in the body when the notification server supports markup, or cannot tell; this is the second change in the patch.
- `is_debug_build` command: the 2.x debug dialog shows only in debug builds, at most once a day.
- CSP `style-src 'self'` blocks inline style attributes: style with classes only.
- `scripts/tauri.sh` also runs the tests of the patched notification plugin.

Parity gaps (deliberate):

- Lists: language flags are text badges; fixed page sizes; the Twitch emotes button is gone (site not on the allowlist); streaming errors do not tell provider and version errors apart and have no Download button; search history shows dates; no 60 s refresh of stream data while watching; no return to the previous page after login.
- Channel: description links are URLs only (no `@user` or reddit shortcuts); no link context menu; `/channel/<login>` redirects to `/channel/<id>`; links with an all-digit login open in the browser; teams on one page.
- Settings: autosave instead of Apply and Discard; no file picker for executables; no row icons or language flags; one notification provider; the 2.x streams page is split into streams and lists; channels page without infinite scroll; hotkeys are recorded on keydown, Tab cannot be recorded, and conflicts get a new warning.
- Services: the quit dialog has no "quit and keep streams" (the Rust exit stops all streams); tray Quit exits without a dialog; no taskbar badge on Windows; the version record lives in `localStorage`; the about page has no platform, architecture or build date, and its donation and chat links are plain text; a grouped notification lists names only; the new-release dialog is left to the phase 4 updater.

Open items (LOW unless noted, details in `.audit/AUDIT.md`):

- "Copy link" from the native context menu may fail on WebKitGTK, because it runs without a user gesture (MEDIUM, not verified). Test on all three systems; if it fails, use `tauri-plugin-clipboard-manager`.
- The page owns window close: a hung page makes the close button do nothing (2.x was the same), and the close-to-tray decision is read from `isVisible()`.
- The sign-in hint flashes while the startup login restore runs; infinite scroll stops loading by itself after 4 pages; team pages fetch live members in serial chunks; abort and quality-change timing gaps of milliseconds; search history is not deduplicated on load; more than 500 live followed streams can repeat notifications; the user's vodcast regexp runs on stream titles (own pattern, titles up to 140 characters).
- Not run in a real window: every page, layout, themes, context menus, clipboard, notifications and their clicks, tray items, dialogs, hotkey recording.

### Phase 4: packaging and CI (1-2 weeks)

- Artifacts: Windows x64 NSIS installer and portable `.zip`; Linux x86_64 AppImage and `.tar.gz`; macOS universal (arm64 + x64) `.dmg` and `.app.tar.gz`. The current macOS build is x64 only, so Apple Silicon users get a native build for the first time.
- Updater: signing key made with `tauri signer generate`, private key and password as CI secrets, public key in `tauri.conf.json`. Endpoint: `latest.json` on the latest GitHub release, built by the release job. Supported for the NSIS installer, AppImage and macOS `.app`.
- CI: test job (lint, `cargo test`, `cargo clippy`, Vitest, `svelte-check`, e2e on Linux with Xvfb and on Windows). Release job on tags as a native runner matrix (`windows-latest`, `ubuntu-22.04` for an older glibc, `macos-latest`). Every action pinned by commit SHA. NSIS through Wine on Ubuntu goes away.
- Supply chain: weekly scheduled `osv-scanner` on `package-lock.json` and `Cargo.lock`, plus `cargo audit`.
- E2E smoke suite: start the app, open the streams list from a mocked Twitch fixture, launch the fake Streamlink executable from the UI, and check that its output reaches the page.

### Phase 4 results (2026-12-06)

Version 3.0.0-alpha.5. Three Fable builders in parallel (updater, CI and release, end-to-end suite), each unit reviewed by Opus and Fable, one Opus arbiter round, three Astra security passes, Jev for severity and fix-now, one fix round by the same builders; see `.audit/AUDIT.md` round 22. 227 Vitest tests, 115 Rust tests plus 7 of the patched notification plugin, 9 `node:test` tests of the release scripts and the end-to-end smoke test pass in Docker; svelte-check, clippy, fmt, actionlint and shellcheck are clean. No release was built on GitHub yet, and nothing ran on Windows or macOS.

Release procedure and asset names: see "Releases (maintainers)" in [CONTRIBUTING.md](CONTRIBUTING.md).

Updater reference:

- `src-tauri/src/updater.rs`: commands `update_check` and `update_install`, the page passes no arguments. Full releases read `https://github.com/maxysoft/streamlink-twitch-gui/releases/download/updater/latest.json`, pre-releases `beta.json`. Debug builds never check. Download URLs outside this repository's release downloads are rejected. One check or install runs at a time. The check has a 30 s limit; the download has 30 s to connect and 60 s without data, but no total limit. Plugin features: `rustls-tls`, `zip`, `system-proxy`.
- Self-update works for the NSIS install (no `portable` file next to the exe), an AppImage whose file and folder are writable and whose `APPDIR` contains the running exe, and a macOS `.app` whose parent folder is writable. All other builds show a Download button that opens the release page.
- Linux and macOS: download, install, stop streams, restart. Windows: download, then the plugin hook stops streams, saves the window state and runs Tauri's exit cleanup, then the passive NSIS installer runs and starts the app again. If the installer cannot start, the app restarts and the cause is only in the log.
- Page: same order and snooze as 2.x. "Ignore" and "up to date" wait 7 days (`checkagain` in the `versioncheck` record in `localStorage`); Esc does not snooze; a failed check is only logged. Pending settings saves must succeed before an install, and the dialog cannot be closed while installing.
- With `createUpdaterArtifacts` on, bundling needs the signing key. Local bundle builds without it fail: use `--no-bundle`, or `--config '{"bundle":{"createUpdaterArtifacts":false}}'`.
- macOS builds are ad-hoc signed, so after an update the keychain may ask again for access to a token stored there, or refuse it; then the user signs in again.

End-to-end reference:

- `e2e/`: own W3C WebDriver client over `fetch`, `node:test`, a mock Twitch server on `127.0.0.1:47811`, and a fake Streamlink (`e2e/fake-streamlink.mjs`, run by Node as provider `streamlink-python`). `npm run e2e:build` builds the debug app with `vite build --mode e2e` and `src-tauri/tauri.e2e.conf.json`, whose CSP must equal the production CSP plus the mock origin. `npm run e2e` runs the suite. Linux: it needs `tauri-driver` on `PATH` and free ports 4444, 4445 and 47811.
- Windows: WebView2 runtime 150 and later ignores the `WEBVIEW2_*` environment variables in elevated processes, and CI runners are elevated, so msedgedriver cannot launch the app with a debugging port (`DevToolsActivePort file doesn't exist`). The e2e config opens WebView2 port 47812 through the window's `additionalBrowserArgs` (WebView2 API, honoured when elevated), and the suite starts the app and msedgedriver itself and attaches with `debuggerAddress`; `tauri-driver` is not used. msedgedriver comes from `E2E_NATIVE_DRIVER`, else `PATH`, and must match the WebView2 runtime version (CI: `EDGEWEBDRIVER`, same version as Edge and WebView2 on the runner). Free ports: 4444, 47811 and 47812.
- `npm run e2e:build` fails unless the e2e windows equal the production windows plus `additionalBrowserArgs`. That setting replaces the wry default arguments, so its value restates `--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection` by hand; the check does not compare it.
- `scripts/e2e.sh` runs both in Docker under Xvfb (CI job `e2e-linux`).
- Linux uses a temporary config folder. Windows uses the real `%APPDATA%` and `%LOCALAPPDATA%` folders of the app: the suite refuses to start if they exist without its `.stgui-e2e` marker, and deletes them afterwards.
- `src/lib/twitch/client.ts` reads `VITE_TWITCH_ORIGIN` only in mode `e2e`. The release job also fails when that variable is set or `build/` contains `127.0.0.1`.

Open items (LOW unless noted, details in `.audit/AUDIT.md`):

- Never run yet: the release and manifest workflows, a real update on any system, the Windows installer hook. This needs a push and a test tag.
- Scheduled scans run only from the default branch `master`, which keeps its own older scan, so until the cutover the `tauri` lockfiles are scanned only on push and pull request (MEDIUM, user decision).
- The manifest is unsigned: someone with write access to the release assets could offer an older signed build as a newer version. Three quick publishes can drop the middle manifest run; `--clobber` leaves a short 404 gap; on a `release` event the manifest job runs the tag's copy of its script. Tauri downloads linuxdeploy at build time without a pin. `cargo audit` and `osv-scanner` skip the patched notification plugin. The `e2e-linux` job builds the Docker image on every run. The 2.x `--versioncheck` flag has no replacement.

### Phase 5: cutover (1 week)

- Betas `3.0.0-beta.N` from the branch, manual test matrix on Windows 10 and 11, macOS (arm64 and x64), Ubuntu LTS, Fedora, X11 and Wayland, NVIDIA and Intel/AMD.
- Delete `legacy/`, Grunt, webpack, `build/` NW.js resources, the NSIS script and the AppImage build env. Update README, CONTRIBUTING, CHANGELOG `3.0.0`, and merge to `master`.

### Phase 5 results (2026-12-06)

Version 3.0.0-beta.1, the first beta.

Removed: `legacy/` (934 files: the NW.js app with its Ember sources and tests, Gruntfile, webpack config, NW.js build resources, NSIS script and AppImage build env), `UPGRADE_PLAN.md` (the 2.x dependency plan), `.github/release_template.md` (the Grunt release template), the codecov rule in `.github/dependabot.yml`, and the unused locale keys `routes.about.about.nwjs`, `.platform`, `.arch` and `.built`. README and CONTRIBUTING now describe 3.x only. The 2.x data import (`src-tauri/src/legacy.rs`, `src/lib/settings/legacy.ts`) stays.

Decisions:

- Beta first: betas are tagged on `tauri`. The merge to `master` follows the manual tests.
- With the merge, `branches:` in `.github/workflows/tauri.yml` moves from `tauri` to `master`, and the scheduled scans start running, because GitHub runs schedules only from the default branch.

Manual test checklist for each beta. Mark every cell as pass, fail (with issue number) or not tested:

| Check | Windows 10 | Windows 11 | macOS arm64 | macOS x64 | Ubuntu LTS X11 | Ubuntu LTS Wayland | Fedora Wayland | NVIDIA |
|---|---|---|---|---|---|---|---|---|
| Install and first start | | pass | | | | | | |
| 2.x settings import | | pass | | | | | | |
| Login | | pass | | | | | | |
| Streams list | | pass | | | | | | |
| Launch a stream in the player | | pass | | | | | | |
| Chat | | pass | | | | | | |
| Notifications and tray | | pass | | | | | | |
| Update from beta.1 to the next beta | | not tested (needs beta.2) | | | | | | |
| Window state restored after restart | | pass | | | | | | |
| Portable zip or tar.gz shows the Download button | | not tested (needs beta.2) | | | | | | |

## Risks

| Risk | Effect | Mitigation |
|---|---|---|
| WebKitGTK rendering or performance on Linux | Blank window, slow scrolling | Phase 0 tests on NVIDIA and Wayland. Compositing workaround. Re-check CEF when Tauri 3 is stable. |
| Ember behaviour lost in the rewrite | Regressions in edge cases | Port route by route against `legacy/`, port test cases first, beta releases |
| Updater signing key lost | Existing installs can never update again | Keep a second offline copy of the key and password |
| No code signing | Gatekeeper and SmartScreen warnings (as today) | Ad-hoc signing on macOS. Real certificates are a separate decision. |
| Twitch changes CORS for an endpoint | Login check or API calls fail | `http` plugin fallback, limited to that host |

## Not decided yet

- Code signing certificates for Windows and macOS (paid, needed to remove OS warnings).
- Twitch device code login as a replacement for the local redirect server. It needs the Twitch app to be registered as a public client.
