# Contributing to Streamlink Twitch GUI

Want to get involved? Thanks! There are plenty of ways to help!


## Reporting issues

A bug is a *demonstrable problem* that is caused by the code in the repository. Good bug reports are extremely helpful - thank you!

Please read the following guidelines before you [report an issue][issues]:

1. **Use the GitHub issue search** — check if the issue has already been reported. If it has been, please comment on the existing issue.

2. **Check if the issue has been fixed** — the latest `master` or development branch may already contain a fix.

3. **Isolate the demonstrable problem** — make sure that the code in the project's repository is *definitely* responsible for the issue.

Please try to be as detailed as possible in your report too. What is your environment? What steps will reproduce the issue? What would you expect to be the outcome? All these details will help people to assess and fix any potential bugs.


## Feature requests

Feature requests are welcome. But take a moment to find out whether your idea fits with the scope and aims of the project. It's up to *you* to make a strong case to convince the project's developers of the merits of this feature. Please provide as much detail and context as possible.


## Translating

Please see the detailed translation guidelines on the project's [wiki][wiki].


## Developing and building

The `tauri` branch rebuilds the app on [Tauri 2](https://tauri.app) and SvelteKit, see [TAURI_PLAN.md](TAURI_PLAN.md). The NW.js app lives in `legacy/` as the porting reference until the cutover. Build and test it as described in CONTRIBUTING.md on `master`; `legacy/scripts/test.sh` runs its CI steps in Docker.

### Layout

- `src/`: SvelteKit app (Svelte 5, TypeScript), built as a static SPA. SvelteKit 3 reads its config from `vite.config.ts`.
- `src-tauri/`: Rust crate, `tauri.conf.json`, and `capabilities/`, which list the only permissions the page gets.
- `scripts/tauri.Dockerfile`, `scripts/tauri.sh`: toolchain image and runner.

### Building and testing in Docker

`scripts/tauri.sh` runs a command in the toolchain container (Rust 1.100.1, Node 26.14.0, WebKitGTK 4.1, Xvfb, `tauri-driver`, `WebKitWebDriver`), so only Docker is needed on the host.

```bash
# npm ci, svelte-check, vite build, cargo fmt --check, cargo clippy, cargo test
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
- The binary in `dist/` runs on a Linux desktop with WebKitGTK 4.1 installed (`webkit2gtk-4.1` on Arch, `libwebkit2gtk-4.1-0` on Debian and Ubuntu).

### Spike builds for Windows and macOS

The "Tauri" workflow runs its spike job on manual dispatch only: Actions tab, "Tauri", "Run workflow" on branch `tauri`, or `gh workflow run tauri.yml --ref tauri`. It uploads, for 14 days:

- Windows: NSIS installer. SmartScreen warns because it is unsigned ("More info", "Run anyway").
- macOS (arm64): ad-hoc signed `.app` in a `.tar.gz`. After unpacking, run `xattr -dr com.apple.quarantine "Streamlink Twitch GUI.app"` once.
- Linux: the binary, built on Ubuntu 22.04, in a `.tar.gz`.

Artifacts are named `streamlink-twitch-gui-<version>-spike-<os>-<arch>`.

### Version and dependency checks

- `package.json` is the single version source; `tauri.conf.json` reads it. `scripts/check-version.sh` warns when `src-tauri/Cargo.toml` or the newest CHANGELOG.md heading differ. It runs as the first CI step and never fails the build.
- `.github/workflows/tauri.yml` runs `scripts/tauri.sh` on every push and pull request to `tauri`.
- `.github/workflows/dependency-scan.yml` runs `osv-scanner` on `package-lock.json` and `src-tauri/Cargo.lock` every Monday, on manual dispatch, and on pushes and pull requests that change them or `osv-scanner.toml`. It fails on any advisory not listed in `osv-scanner.toml`, where each accepted advisory has a reason and an `ignoreUntil` date.


## Pull requests

Good pull requests - patches, improvements, new features - are a fantastic help. They should remain focused in scope and avoid containing unrelated commits.

**Please ask first** before embarking on any significant pull request (e.g. implementing features, refactoring code, porting to a different language), otherwise you risk spending a lot of time working on something that the project's developers might not want to merge into the project.

Please adhere to the coding conventions used throughout a project (indentation, white space, accurate comments, etc.) and any other requirements (such as test coverage).

Adhering to the following process is the best way to get your work included in the project:

1. [Fork][howto-fork] the project, clone your fork, and configure the remotes:
   ```bash
   # Clone your fork of the repo into the current directory
   git clone git@github.com:<YOUR-USERNAME>/streamlink-twitch-gui.git
   # Navigate to the newly cloned directory
   cd streamlink-twitch-gui
   # Assign the original repo to a remote called "upstream"
   git remote add upstream https://github.com/streamlink/streamlink-twitch-gui.git
   ```

2. If you cloned a while ago, get the latest changes from upstream
   ```bash
   git checkout master
   git pull upstream master
   ```

3. Create a new topic branch (off the main project branch) to contain your feature, change, or fix:
   ```bash
   git checkout -b <TOPIC-BRANCH-NAME>
   ```

4. Commit your changes in logical chunks. Please adhere to these [git commit message guidelines][howto-format-commits] or your code is unlikely be merged into the project. Use git's [interactive rebase][howto-rebase] feature to tidy up your commits before making them public.

5. Locally merge (or rebase) the upstream branch into your topic branch:
   ```bash
   git pull [--rebase] upstream master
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


  [license]: https://github.com/streamlink/streamlink-twitch-gui/blob/master/LICENSE
  [issues]: https://github.com/streamlink/streamlink-twitch-gui/issues
  [wiki]: https://github.com/streamlink/streamlink-twitch-gui/wiki
  [howto-fork]: https://help.github.com/articles/fork-a-repo
  [howto-rebase]: https://help.github.com/articles/interactive-rebase
  [howto-format-commits]: http://tbaggery.com/2008/04/19/a-note-about-git-commit-messages.html
  [howto-open-pull-requests]: https://help.github.com/articles/using-pull-requests
  [NW.js]: https://github.com/nwjs/nw.js
  [NW.js-website]: https://nwjs.io
  [Git]: https://git-scm.com
  [Node.js]: https://nodejs.org
  [Yarn]: https://classic.yarnpkg.com/lang/en/
  [Yarn-global]: https://classic.yarnpkg.com/en/docs/cli/global
  [Ember]: https://emberjs.com/
  [Gruntjs]: http://gruntjs.com
  [Webpack]: https://webpack.github.io
  [ref-h5bp]: https://github.com/h5bp/html5-boilerplate/blob/master/CONTRIBUTING.md
