# Upgrade plan: Node 26 and dependencies

Status 2026-11-30. Baseline `35859bf3` (same as upstream master), version 2.5.3, Node 22, NW.js 0.83.0.

Decisions taken: drop 32-bit Linux builds; Ember migration is a separate project, not part of this plan.

## Requirements for Node 26

Two separate Node versions matter: the one that runs the build tools, and the one bundled inside NW.js that runs the app.

1. **Build tools:** Node 26 (tested with 26.12.1) plus Yarn classic 1.22.22. Node 25+ no longer ships Corepack and the official `node:26` Docker image has no `yarn`, so install it with `npm i -g yarn@1.22.22`. Nothing else is needed: the unchanged repo installs, passes all 3835 test assertions and builds (`test:coverage`, `webpack:i18n`, `webpack:prod`) on Node 26 with no warnings.
2. **App runtime:** NW.js 0.121.0, which bundles Node 26.12.1 and Chromium 158. All 3835 assertions pass on it, and the pinned `nw-builder` fork downloads it without changes.
3. **No 32-bit Linux:** NW.js 0.111.0 (Node 25.8.2) is the last release with `linux-ia32`. Node 26 inside the app means the `linux32` tarball and i686 AppImage go away.
4. **Two code fixes** for deprecation warnings that NW.js 0.121.0 prints at runtime:
   - `src/app/utils/linkparser.js` imports Node's deprecated built-in `punycode` (DEP0040). Import `punycode/` instead, which is the npm package already in `dependencies`.
   - `src/app/utils/node/fs/download.js` and `src/app/utils/node/http/HttpServer.js` call `url.parse()` (DEP0169). Use `new URL()`.
5. **User OS support:** Windows 10 or newer, 64-bit Linux, and the macOS minimum of Chromium 158 (check the NW.js 0.121.0 release notes).

## Phase 0: tooling (CI only, no version bump)

Done 2026-11-30 (`2b6197f7`, `773b85ef`, `e194cdf6`, `c372b9a6`). The lock lives in the git directory so all worktrees share it, and `node_modules` is one volume per checkout. The scan uses `osv-scanner` v2.7.1 and a reviewed baseline in `osv-scanner.toml`.

- `scripts/test.sh`: runs install, tests and builds in Docker. Uses `node:26.12.1-bookworm` pinned by digest, Yarn 1.22.22, `xvfb` and the NW.js system libraries, takes a `flock` lock inside the repo, and uses named volumes for `node_modules`, the Yarn cache and `build/cache`. Every later phase verifies through it.
- `scripts/check-version.sh` as a CI step: `package.json` version must equal the newest `CHANGELOG.md` heading.
- Scheduled CI job (weekly): `osv-scanner` on `yarn.lock`.
- Pin `ember-localstorage-adapter` to a commit SHA instead of the `#update-ember-latest` branch.

## Phase 1: Node 26 and NW.js 0.121.0 (release 2.6.0)

Done 2026-11-30 (`3ea4667b`, `058d2cfa`, `43559da4`, `e231f73f`, `ac1ac9da`, `6cccf430`). `src/app/utils/node/http/getRedirected.js` was a third `url.parse()` user; it now resolves redirects with `new URL( location, url )` and rejects https to http redirects. `HttpServer` parses `req.url` against `http://localhost` and answers 404 when that throws. The OAuth `/token` route reads its query from `searchParams`. Review additions: minimum macOS is now 13 Ventura (Chrome 151+), and the release, changelog and bugs links plus the update check point at `maxysoft/streamlink-twitch-gui`.

Still open before publishing 2.6.0:

- The release job in `.github/workflows/main.yml` runs only when `github.repository == 'streamlink/streamlink-twitch-gui'`, so a tag push on the fork builds nothing. Change that condition or publish the release by hand. Done 2026-12-01: the condition now names `maxysoft/streamlink-twitch-gui`.
- The app manifest `src/app/package.json` starts NW.js in NW1 mode (`--disable-features=nw2`). Tests do not use that manifest, so whether 0.121.0 still honours NW1 mode is unchecked.
- Builds untagged since `v2.5.3` show `v2.5.3-N-g<hash>` in the About page (`git describe`); tag the release commit `v2.6.0`.

- `package.json`: `engines.node` set to `>=26.0.0`.
- `.github/workflows/main.yml`: `NODE_VERSION: 26` for test and release jobs. GitHub runner images have Yarn preinstalled; if the Windows job lacks it, add `npm i -g yarn@1.22.22`.
- `build/tasks/configs/nwjs.js`: version `0.121.0` for every target.
- Remove `linux32` from `build/tasks/common/platforms.js` and the configs that list it: `appimage.js`, `clean.js`, `compile.js`, `compress.js`, `copy.js`, `dist.js`, `nwjs.js`, `shell.js`.
- The `punycode` and `url.parse()` fixes from the requirements above.
- Docs that mention the Node version or supported platforms; CHANGELOG entry.
- Not covered by the Docker check and needed before release: Windows and macOS packaging (NSIS, Wine, `.app`), the x86_64 AppImage, and a manual smoke test on a real desktop (tray, notifications, launching Streamlink, chat).

## Phase 2: in-range updates, no code changes (release 2.6.1)

Done 2026-11-30 (`dce970f1`, `bccfbbee`, `afe4dd33`, `6e507e8f`, `fca37e34`, `3f337e7c`). webpack 5.113 moved its Harmony* dependency classes and no longer depends on `terser-webpack-plugin`, so the ember app loader detects exports by dependency type and `terser-webpack-plugin` 5.3.17 is now declared. The coverage Babel pass emits no source maps, because the Babel 6 copy in `inject-loader` ran out of memory merging them, and the release asset upload sets `duplex: "half"` for the built-in `fetch`. The app imports the full Bootstrap CSS, so `vendor.css` changes; 3.4.1 has two unfixed JavaScript plugin advisories, ignored in `osv-scanner.toml`. Review fixes (`7e1e3ace`, `accfc3eb`): the release deploy now fails when a GitHub API call fails, and updates an existing release by its ID.

- Patch and minor: `grunt` 1.6.3, `grunt-cli` 1.5.0, `minimist` 1.2.8, `punycode` 2.3.1, `semver` 7.8.6, `flag-icons` 7.6.0, `webpack` 5.113.0, `html-webpack-plugin` 5.6.8, `mini-css-extract-plugin` 2.10.2, `loader-utils` 3.3.1, `istanbul-lib-coverage` 3.2.2, `istanbul-lib-report` 3.0.1, `istanbul-reports` 3.2.0, `ember-compatibility-helpers` 1.2.7, `chrome-remote-interface` 0.34.0.
- `webpack-subresource-integrity` from `5.0.0-alpha.5` to the latest stable 5.x (not the `5.2.0-rc.1` pre-release).
- All `@babel/*` packages to the latest 7.x (fixes the `@babel/helpers` advisory). Replace `@babel/plugin-proposal-class-properties` with `@babel/plugin-transform-class-properties`.
- `bootstrap` 3.4.1, the last 3.x. Only its Less variables are used, so its JavaScript XSS advisories never applied.
- Resolution `"**/jquery": "^3.7.1"`, which fixes the jQuery XSS advisories in the copy bundled with `ember-source` 3.7.1.
- Remove `node-fetch` and use the built-in `fetch` in `build/tasks/common/github-api.js`.
- Re-resolve the lockfile so transitive fixes land: `nanoid`, `colord`, `diff`, `ajv`, `path-to-regexp`, `yaml`.

## Phase 3: major updates with config changes (release 2.6.2)

Done 2026-11-30 (`bc5ecc0e`, `e5c4532e`, `9bda35c8`, `d0928a01`, `c91e39f3`, `a2bbaab6`, `7be91f1e`, `cda043f9`, `5221df54`). Built CSS is byte-identical apart from the banner, and coverage is unchanged apart from `linkparser`. Less uses `math: "parens"`: less 3.13.1 turned `strictMath: true` into its legacy strict mode, which matches parens, not always. less-loader 13 gets `lessLogAsWarnOrErr: false`, so Less warnings stay logger lines as with less-loader 11. The only one left is the `&:extend` of a complex selector in `radio-buttons/styles.less:22`, and fixing it changes the CSS. Six Less lines changed for Less 4.9 deprecations (mixin calls with `()`, `@keyframes @{name}`). load-grunt-config 4 loads `js-yaml-js-types`, which requires `js-yaml` without declaring it, so the root devDependency `js-yaml` 4.x keeps version 4 hoisted. No repo file imports it, but removing it breaks loading the Gruntfile. The ESLint 9 flat config keeps ESLint 8 results: `globals` 13.x (the same lists), `caughtErrors: "none"`, and `no-extra-semi` and `no-inner-declarations` added back. eslint-webpack-plugin is 5.0.3. sinon 22 also fakes `nextTick` and `queueMicrotask` by default, so three tests set `toNotFake`. global-tld-list 1.x is used through `isTld()`. Review fixes: the link parser no longer throws on invalid `xn--` labels (`e0bda069`), `test-exclude` resolves to 8.0.0 for the glob advisory and the minimatch advisory is ignored until 11.x is accepted (`861f80d2`), and the scan ignore entries use `effectiveUntil` (`2be06458`).

Each one is a separate commit, verified on its own:

- `less` 4.9 + `less-loader` 13: set `lessOptions.math: "parens"` so the Bootstrap 3 variables compile as before. Compare the built CSS.
- `css-loader` 7, `babel-loader` 10, `babel-plugin-istanbul` 8, `istanbul-lib-source-maps` 5, `grunt-webpack` 8, `load-grunt-config` 4, `yaml-loader` 0.9.
- ESLint 8.44 to 9: convert `.eslintrc.json` to `eslint.config.js` (flat config), `eslint-webpack-plugin` 5, `@babel/eslint-parser` latest 7.x. ESLint 10 needs Babel 8 (see below).
- `sinon` 22; `qunit` to the latest 2.x (the `ember-qunit` 3.5.1 resolution stays).
- Runtime libraries, where the API needs checking: `entities` 9 (ESM-only, bundled by webpack) in `src/app/services/notification/data.js`, `global-tld-list` 1.x in `src/app/utils/linkparser.js`, `roboto-fontface` 0.10 (font file paths).

## Not updated in this plan

- **Ember-bound packages**, which move only together with the Ember migration: `ember-source`, `ember-data`, `ember-data-model-fragments`, `ember-intl`, `ember-fetch`, `ember-inflector`, `ember-qunit`, `@ember/test-helpers`, `ember-decorators`, `@ember-decorators/argument`, `@glimmer/syntax`, `babel-plugin-ember-modules-api-polyfill`, the two `babel6-plugin-strip-*` plugins, and `qunit` 3.
- **Babel 8 and ESLint 10:** Babel 8 cannot replace the Ember 3.x Babel plugins, and `@babel/eslint-parser` 8 (the only parser for ESLint 10) needs Babel 8.
- **`bootstrap` 5:** no Less sources, different CSS; a full restyle for no gain.
- **`font-awesome` 4.7:** newer versions are a different package with different icon names.
- **`nw-builder`:** stays on the pinned fork. Upstream 4.x is a rewrite with a different API and the fork already handles 0.121.0.
- **`inject-loader` 4.0.1:** no successor, used by 70 test files. It brings in Babel 6, the source of the critical `babel-traverse` advisory, but that only runs at test build time.
- **`growly`, `snoretoast`:** already at their latest versions.
- **Yarn classic:** stays. Moving to npm or pnpm means rewriting the 50 `resolutions` entries for no gain.

## Later: Ember migration (separate project)

Staged releases, each with full tests: 3.7 to 3.28 (native decorators replace `ember-decorators`), then 4.12, 5.12, 6.x and 7.4, with `ember-data` 5.x, `ember-data-model-fragments` 9, a replacement for `ember-localstorage-adapter` that keeps the stored settings readable, `ember-intl` 9, `ember-qunit` 9 and `@ember/test-helpers` 5. After that: Babel 8, ESLint 10, and removal of the Ember 3.x Babel plugins. Scope: 351 JS files, 73 templates, 196 `.extend()` calls, 100 `computed()`, 20 observers.

## Notes

- The fork is currently identical to upstream. These changes make it diverge, so later upstream merges will conflict in `package.json` and `yarn.lock`.
- The release job only runs in the `maxysoft/streamlink-twitch-gui` repository (`if: github.repository == ...` in `main.yml`). A pushed `v*` tag runs the tests, builds every package and publishes a GitHub release with the assets. Tags `v2.6.0`, `v2.6.1` and `v2.6.2` sit on the last commit of each phase. The `v2.6.2` release was published without assets, see the next note. The deploy now refuses to publish without the checksums file, which `dist:all` writes last.
- `**/yauzl` is resolved to 3.4.0. With yauzl 2.10 (through `extract-zip` 1.7 in the nw-builder fork), unpacking the Windows and macOS NW.js zips stalls on Node 26. Node then exits 0 with nothing built, so `dist:all` reports success. Removing the resolution breaks packaging for those platforms.
- The AppImage build image `ghcr.io/streamlink/appimage-buildenv-x86_64` is pinned by digest in `build/tasks/configs/appimage.js`. Upstream prunes old tags, and a removed digest fails the release job with `manifest unknown`. To bump it, take the newest tag's digest. The `libatomic` dependency names the exact version preinstalled in that image (`rpm -q libatomic`), so the digest pins it too. A bare package name makes dnf upgrade it from the live repo. `get-dependencies.sh` still uses yum-utils `repoquery` flags and needs porting to `dnf repoquery` before its next use.
