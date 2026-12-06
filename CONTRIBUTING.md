# Contributing to Streamlink Twitch GUI

Want to get involved? Thanks! There are plenty of ways to help!


## Reporting issues

A bug is a *demonstrable problem* that is caused by the code in the repository. Good bug reports are extremely helpful - thank you!

Please read the following guidelines before you [report an issue][issues]:

1. **Use the GitHub issue search** — check if the issue has already been reported. If it has been, please comment on the existing issue.

2. **Check if the issue has been fixed** — the latest `tauri` branch or beta release may already contain a fix.

3. **Isolate the demonstrable problem** — make sure that the code in the project's repository is *definitely* responsible for the issue.

Please try to be as detailed as possible in your report too. What is your environment? What steps will reproduce the issue? What would you expect to be the outcome? All these details will help people to assess and fix any potential bugs.


## Feature requests

Feature requests are welcome. But take a moment to find out whether your idea fits with the scope and aims of the project. It's up to *you* to make a strong case to convince the project's developers of the merits of this feature. Please provide as much detail and context as possible.


## Translating

Each language is one JSON file in `src/lib/i18n/locales/`, and `en.json` is the reference. `src/config/locales.json` lists the languages and their contributors.


## Developing and building

The app is built on [Tauri 2](https://tauri.app) with SvelteKit and Rust. [TAURI_PLAN.md](TAURI_PLAN.md) records the design decisions and the reference notes of each phase. Development happens on the `tauri` branch until it is merged to `master`.

### Layout

- `src/`: SvelteKit app (Svelte 5, TypeScript), built as a static SPA. SvelteKit 3 reads its config from `vite.config.ts`.
- `src-tauri/`: Rust crate, `tauri.conf.json`, and `capabilities/`, which list the only permissions the page gets.
- `e2e/`: end-to-end smoke suite.
- `scripts/tauri.Dockerfile`, `scripts/tauri.sh`: toolchain image and runner.

### Building and testing in Docker

`scripts/tauri.sh` runs a command in the toolchain container (Rust 1.100.1, Node 26.14.0, WebKitGTK 4.1, Xvfb, `tauri-driver`, `WebKitWebDriver`), so only Docker is needed on the host.

```bash
# node --test scripts/*.test.mjs, npm ci, svelte-check, Vitest, vite build, cargo fmt --check, cargo clippy, cargo test, notification plugin tests
scripts/tauri.sh

# run any other command in the same container
scripts/tauri.sh npm run check
scripts/tauri.sh sh -c 'cd src-tauri && cargo test'

# debug build with the frontend embedded, copied to dist/ on the host
scripts/tauri.sh sh -c 'npx tauri build --debug --no-bundle && mkdir -p dist && cp src-tauri/target/debug/streamlink-twitch-gui dist/'
```

- The image is tagged with the hash of `scripts/tauri.Dockerfile` and built on first use.
- `node_modules` and `src-tauri/target` live in the named volumes `stgt-node-modules-<hash>` and `stgt-target-<hash>`, where `<hash>` comes from the checkout path, so every git worktree has its own. Remove them together with the worktree. The cargo registry and the npm cache are shared through `stgt-cargo-registry`, `stgt-cargo-git` and `stgt-npm-cache`.
- Runs wait for each other through a lock file in the git directory (`stgui-tauri.lock`, 540 s timeout), so two builds never run at the same time.
- A plain debug build (`cargo build`) loads the page from the Vite dev server on port 1420. Use `npx tauri build --debug` to embed the built frontend instead.
- Under Xvfb, WebKitGTK shows a blank window unless compositing is off: `xvfb-run -a env WEBKIT_DISABLE_COMPOSITING_MODE=1 ./src-tauri/target/debug/streamlink-twitch-gui`.
- The binary in `dist/` runs on a Linux desktop with WebKitGTK 4.1 (`webkit2gtk-4.1` on Arch, `libwebkit2gtk-4.1-0` on Debian and Ubuntu) and libayatana-appindicator3 (`libayatana-appindicator` on Arch, `libayatana-appindicator3-1` on Debian and Ubuntu) installed.

### Building without Docker

Install Rust 1.94 or newer, Node.js 26 or newer and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your system. On Debian and Ubuntu the packages are `libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev libssl-dev patchelf file`.

```bash
npm ci

# app with hot reload
npm run tauri dev

# svelte-check and Vitest
npm run check
npm test

# Rust tests
(cd src-tauri && cargo test)

# release binary in src-tauri/target/release/
npm run tauri build -- --no-bundle
```

Bundling (installer, AppImage, dmg) needs the updater signing key, because `createUpdaterArtifacts` is on. To bundle without it, run `npm run tauri build -- --config '{"bundle":{"createUpdaterArtifacts":false}}'`.

### End-to-end tests

`scripts/e2e.sh` builds the debug app and runs the smoke suite in Docker under Xvfb. The suite starts the app, opens the streams list from a mock Twitch server, launches a fake Streamlink and checks that its output reaches the page. CI also runs it on `windows-latest`, where the suite attaches msedgedriver to the app's WebView2 debugging port; see "End-to-end reference" in [TAURI_PLAN.md](TAURI_PLAN.md).

### Test builds for Windows and macOS

The "Tauri" workflow builds all three systems on manual dispatch: Actions tab, "Tauri", "Run workflow" on branch `tauri`, or `gh workflow run tauri.yml --ref tauri`. These builds get no secrets, so they have no updater artifacts. The files are kept as workflow artifacts named `streamlink-twitch-gui-<version>-<Windows|Linux|macOS>` for 14 days.

- Windows: SmartScreen warns because the installer is unsigned ("More info", "Run anyway").
- macOS: the app is ad-hoc signed. If Gatekeeper blocks it, run `xattr -dr com.apple.quarantine "/Applications/Streamlink Twitch GUI.app"` once.

### Version and dependency checks

- `package.json` is the single version source; `tauri.conf.json` reads it. `scripts/check-version.sh` warns when `src-tauri/Cargo.toml` or the newest CHANGELOG.md heading differ. It runs as the first CI step and never fails the build.
- `.github/workflows/tauri.yml` runs `scripts/tauri.sh` on every push and pull request to `tauri`.
- `.github/workflows/dependency-scan.yml` runs `osv-scanner` on `package-lock.json` and `src-tauri/Cargo.lock` every Monday, on manual dispatch, and on pushes and pull requests that change them or `osv-scanner.toml`. It fails on any advisory not listed in `osv-scanner.toml`, where each accepted advisory has a reason and an `ignoreUntil` date.


## Releases (maintainers)

1. Once: create the GitHub environment `release` with a deployment rule for tags `v*` (required reviewers optional). Store `TAURI_SIGNING_PRIVATE_KEY` (content of `.secrets/updater.key`) and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (content of `.secrets/updater.password`) as its environment secrets, not as repository secrets. Keep an offline copy of both, then delete `.secrets/`. Without the key, installed apps can never update again.
2. Bump the version (`package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`), add the `CHANGELOG.md` entry, push a tag `vX.Y.Z`.
3. The "Tauri" workflow runs the tests and the Linux end-to-end job, builds signed on `windows-latest`, `ubuntu-22.04` and `macos-latest` (environment `release`), and creates a draft release with the 6 assets, 3 `.sig` files and `latest.json` (notes from the CHANGELOG section). Versions with `-` become pre-releases. A re-run uploads into the same draft; a tag whose release is already published fails. A tag that differs from `package.json` only warns.
4. Check the draft and publish it by hand. The "Updater manifest" workflow (events `published` and `released`) copies its `latest.json` to the permanent pre-release `updater`: a pre-release replaces `beta.json`, a full release replaces `latest.json` and `beta.json`, an older version never replaces a newer one. If it did not run, or a run was dropped (GitHub keeps one pending run per concurrency group), run it by hand with the tag.
5. Manual runs of "Tauri" (alpha tests) get no secrets: they build without updater artifacts and keep the files as workflow artifacts for 14 days.

Assets: `streamlink-twitch-gui-{version}-windows-x64-setup.exe`, `-windows-x64-portable.zip` (with a file `portable` next to the exe), `-linux-x86_64.AppImage`, `-linux-x86_64.tar.gz`, `-macos-universal.dmg`, `-macos-universal.app.tar.gz`. Scripts: `scripts/package-release.sh` (names and archives), `scripts/updater-manifest.mjs` (`latest.json` and channel choice).


## Pull requests

Good pull requests - patches, improvements, new features - are a fantastic help. They should remain focused in scope and avoid containing unrelated commits.

**Please ask first** before embarking on any significant pull request (e.g. implementing features, refactoring code, porting to a different language), otherwise you risk spending a lot of time working on something that the project's developers might not want to merge into the project.

Please adhere to the coding conventions used throughout a project (indentation, white space, accurate comments, etc.) and any other requirements (such as test coverage).

Adhering to the following process is the best way to get your work included in the project. Until the merge to `master`, the base branch for pull requests is `tauri`.

1. [Fork][howto-fork] the project, clone your fork, and configure the remotes:
   ```bash
   # Clone your fork of the repo into the current directory
   git clone git@github.com:<YOUR-USERNAME>/streamlink-twitch-gui.git
   # Navigate to the newly cloned directory
   cd streamlink-twitch-gui
   # Assign the original repo to a remote called "upstream"
   git remote add upstream https://github.com/maxysoft/streamlink-twitch-gui.git
   ```

2. If you cloned a while ago, get the latest changes from upstream
   ```bash
   git checkout tauri
   git pull upstream tauri
   ```

3. Create a new topic branch (off the main project branch) to contain your feature, change, or fix:
   ```bash
   git checkout -b <TOPIC-BRANCH-NAME>
   ```

4. Commit your changes in logical chunks. Please adhere to these [git commit message guidelines][howto-format-commits] or your code is unlikely be merged into the project. Use git's [interactive rebase][howto-rebase] feature to tidy up your commits before making them public.

5. Locally merge (or rebase) the upstream branch into your topic branch:
   ```bash
   git pull [--rebase] upstream tauri
   ```

6. Push your topic branch up to your fork:
   ```bash
   git push origin <TOPIC-BRANCH-NAME>
   ```

7. [Open a Pull Request][howto-open-pull-requests] with a clear title and description.

**IMPORTANT**: By submitting a patch, you agree to allow the project owners to license your work 
under the terms of the [MIT License][license].


## Acknowledgements

This contributing guide has been adapted from [HTML5 boilerplate's guide][ref-h5bp].


  [license]: LICENSE
  [issues]: https://github.com/maxysoft/streamlink-twitch-gui/issues
  [howto-fork]: https://help.github.com/articles/fork-a-repo
  [howto-rebase]: https://help.github.com/articles/interactive-rebase
  [howto-format-commits]: http://tbaggery.com/2008/04/19/a-note-about-git-commit-messages.html
  [howto-open-pull-requests]: https://help.github.com/articles/using-pull-requests
  [ref-h5bp]: https://github.com/h5bp/html5-boilerplate/blob/master/CONTRIBUTING.md
