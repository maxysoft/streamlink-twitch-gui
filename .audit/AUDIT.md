# Audit

- Date: 2026-11-30
- Baseline: `35859bf3` (identical to `streamlink/streamlink-twitch-gui` master)
- Fix commits (phase 0): 2b6197f7, 773b85ef, e194cdf6, c372b9a6
- Version: 2.5.3 (phase 0 is CI-only, no shipped artifact changed)
- Process: update check only, no code changed. Outdated check with `npm-check-updates` 17.1.14, CVE scan with `osv-scanner` v2.2.4, both in Docker.

## Findings

| id | path | severity | outcome |
|----|------|----------|---------|
| D1 | `build/tasks/configs/nwjs.js` | HIGH | fixed, 058d2cfa: NW.js 0.121.0 (Chromium 158, Node 26.12.1) on every target, phase 1. Was 0.83.0, whose browser CVEs shipped with every build. |
| D2 | `yarn.lock` (`jquery@3.3.1`, from `ember-source@3.7.1`) | MEDIUM | fixed, afe4dd33, phase 2: resolution `jquery ^3.7.1`. Was open: XSS advisories, fixed in 3.4.0/3.5.0. Bundled into the app. Reachable only where jQuery parses untrusted HTML. |
| D3 | `package.json` (`bootstrap@3.3.1`) | LOW | open, partly fixed in phase 2 (afe4dd33, Bootstrap 3.4.1); GHSA-vxmc-5x29-h64v and GHSA-q58r-hwc8-rm9j have no fixed 3.x version. XSS advisories affect Bootstrap's JS plugins; the app uses its styles only. |
| D4 | `yarn.lock` build-time deps | LOW | open, phase 2 (fca37e34) fixed `@babel/core`, `@babel/helpers`, `ajv`, `colord`, `diff`, `nanoid`, `path-to-regexp`, `yaml`. Remaining: GHSA-r683-j2x4-v87g (`node-fetch@^2.3.0` stub for ember-fetch), the babel-traverse, extract-zip, request, tough-cookie and uuid entries. Originally: `babel-traverse@6.26.0` (critical, no fix), `extract-zip@1.7.0`, `request@2.88.0`, `node-fetch@1.1.0`, `uuid@3.3.2`, `tough-cookie@2.4.3`, `nanoid@3.3.16`, `@babel/helpers@7.14.0`, `ajv`, `colord`, `diff`, `path-to-regexp`, `yaml`. Build and test tooling only, not shipped. |

## Supply chain gaps

- Fixed: `ember-localstorage-adapter` is now pinned to commit `8fa257a5` (2b6197f7). It was a GitHub branch (`#update-ember-latest`).
- Fixed: weekly `osv-scanner` workflow added (e194cdf6). CI had no scheduled job. Dependabot is configured.
- Open: version 2.5.3 is unchanged since 2024-11-04 although dependency and toolchain bumps landed since then. `scripts/check-version.sh` now runs in CI (e194cdf6).

## Dependency scan

- Tools: `osv-scanner` v2.2.4 on `yarn.lock`, `npm-check-updates` 17.1.14 on `package.json`.
- Result (2026-11-30): 17 packages affected by 27 advisories (1 critical, 6 high, 18 medium, 2 low). Outdated: 3 patch, 14 minor, 32 major, 4 zero-major.
- Result (2026-11-30, phase 0): `osv-scanner` v2.7.1 (image pinned by digest `sha256:a70ffffc2bfd...`) on `yarn.lock`: 26 advisory IDs, 27 vulnerabilities. v2.7.1 newly reports GHSA-4x5r-pxfx-6jf8 in `@babel/core` 7.14.3.
- All 26 are recorded in `osv-scanner.toml` as reviewed, each with a reason. Expiry 2027-01-31 for those fixed by plan phase 2. Expiry 2027-05-31 for build-time ones with no fix (`babel-traverse`, `extract-zip`, `request`, `tough-cookie`, `uuid`). With the config the scan exits 0. D1-D4 stay open.

## Round 2 (2026-11-30): Node 26 check

- Docker probe, unchanged repo, `node:26.12.1-bookworm` and `node:22-bookworm` with Yarn 1.22.22: `yarn install`, `grunt test:coverage` (3835 assertions), `webpack:i18n`, `webpack:prod` all pass on both.
- Same repo with NW.js 0.121.0 (Node 26.12.1, Chromium 158): all 3835 assertions pass. Runtime warnings: DEP0040 (`punycode` built-in, `src/app/utils/linkparser.js`) and DEP0169 (`url.parse()`, `src/app/utils/node/fs/download.js`, `src/app/utils/node/http/HttpServer.js`).
- Jev decisions (1 call): keep Yarn classic (0.99), keep the `nw-builder` fork (0.89), Babel 8 and ESLint 10 wait for the Ember migration (noul 0.24), Node 26 switch first (noul 0.75).
- User decisions: drop 32-bit Linux builds; Ember migration is a separate project.
- Plan: `UPGRADE_PLAN.md`.

## Round 3 (2026-11-30): phase 0 tooling

- Process: 1 Fable reviewer, Astra security pass, 1 Opus arbiter for the 3 MEDIUM single-reader findings.
- 2 Jev batches: implementation choices, then severity / real-vs-noise / fix-now. 2 Astra calls.
- Jev implementation choices: baseline ignore file for the scan (0.98), Dockerfile in repo (0.99), `--frozen-lockfile` (0.72, confidence 0.44; Astra: frozen 0.99).

| id | path:line | final sev | raised by | outcome |
|----|-----------|-----------|-----------|---------|
| F1 | `scripts/test.sh:35` | MEDIUM | Fable (arbiter AGREE) | fixed, 773b85ef: `chown` under rootless Docker/podman handed the tree to a subuid. Skipped when `/app` is uid 0. |
| F2 | `scripts/test.sh:23` | MEDIUM (Jev) | Fable (LOW) | fixed, 773b85ef: signals did not reach yarn/grunt and the lock was released while the container ran. Now `TINI_KILL_PROCESS_GROUP=1`, `trap : INT TERM`, container name `stgui-test`. Proof: SIGINT after 10 s stopped a 120 s run, root-created file handed back. |
| F3 | `scripts/test.sh:25` | MEDIUM (Jev) | Fable (LOW) | fixed, 773b85ef: mount-point dirs were root-owned on the host. `mkdir -p` before `docker run`. |
| F4 | `scripts/test.Dockerfile:1` | LOW | Fable | fixed, e194cdf6: CONTRIBUTING claimed the same steps as CI while CI is Node 22. Doc now states Node 26.12.1. |
| F5 | `.github/workflows/dependency-scan.yml:7` | LOW | Fable | fixed, e194cdf6: dependency scan had no `pull_request` trigger. Added. |
| A1 | `scripts/test.sh:23-37` | LOW | Astra (arbiter ADJUST from MEDIUM; Jev LOW, fix-now 0.17) | deferred: workload runs as root in the container. A writable bind mount is not a sandbox whatever the uid, and `-u` breaks rootless. |
| A2 | `scripts/test.sh:17,25-27` | MEDIUM | Astra (arbiter, Jev) | fixed, 773b85ef: lock was per checkout but `node_modules` volume shared. Lock `stgui-test.lock` now in the git common dir, per-checkout volume `stg-node-modules-<hash>`, timeout message added. Jev fix-now 0.35 unsettled; Astra fix_now 0.99, per-checkout 0.97. |
| A3 | `.github/workflows/main.yml` | LOW | Astra | fixed, c372b9a6: pre-existing test job had no explicit token permissions. Now `permissions: contents: read`. Jev 0.55 unsettled; Astra fix_now 0.95. |
| A4 | `scripts/test.Dockerfile` | LOW | Astra | deferred: apt packages not snapshot-pinned. Local test image only, base pinned by digest. Jev fix-now 0.25. |

Verification:

- `scripts/test.sh` (Docker, `node:26.12.1-bookworm`) after fixes: frozen-lockfile install on a fresh volume, 3835 assertions passed, `webpack:i18n` and `webpack:prod` done, 64 s.
- `scripts/check-version.sh`: exit 0. Exit 1 with version changed to 9.9.9 (non-vacuous).

Open items: A1, A4, P1-5, D2-D4. CI workflows in the fork run only after Actions are enabled in the fork settings.

## Round 4 (2026-11-30): phase 1 upgrade

- Baseline: `e9df38d4`
- Commits: `3ea4667b` build!: drop 32-bit Linux, `058d2cfa` NW.js 0.121.0 + Node 26, `43559da4` punycode and `url.parse()` fix, `e231f73f` reject https to http redirects, `ac1ac9da` fork links + update check, `6cccf430` release 2.6.0
- Version: 2.6.0
- Process: 1 Opus builder, reviewers Opus + Fable, Astra security pass + final look (closed), 1 TypeSafe/Jev batch, user decision on fork links.

| id | path:line | final sev | raised by | outcome |
|----|-----------|-----------|-----------|---------|
| P1-1 | `src/app/services/auth/service.js:111` | LOW | Fable | rejected-noise: `src/test/tests/services/auth.js:413` already drives `/token` with the full query through the new URL parsing. |
| P1-2 | `build/tasks/configs/nwjs.js:27` | LOW | Fable | rejected-noise: `dl.nwjs.io` serves `win-ia32` and `osx-x64` for 0.121.0. Only `linux-ia32` is missing (dropped by user decision). |
| P1-3 | `CHANGELOG.md:4` | LOW | Opus | fixed, ac1ac9da: release, changelog and bugs URLs, `update.json` namespace and v2.6.0 compare links now point at the fork. User decision. |
| P1-4 | `CHANGELOG.md:6` | MEDIUM (Jev) | Opus (LOW) | fixed, 6cccf430: entry now states macOS 13 as the new minimum (Chromium 158). Jev MEDIUM 0.85, fix-now 0.81. |
| P1-5 | `src/app/utils/node/http/HttpServer.js:45` | LOW (Jev) | Opus | deferred: pre-existing, `listen( port )` binds all interfaces. Worst case aborts sign-in (state blocks token injection). Planned fix: reject non-loopback `req.socket.remoteAddress` in `handleRequest`. Jev fix-now 0.38. |
| P1-6 | `src/app/utils/node/http/getRedirected.js` | LOW (Jev) | Astra | fixed, e231f73f: `getRedirected` followed https to http redirects. Only caller is the notification icon download. Jev LOW 0.94, fix-now 0.52. Astra final look: closed. |

Verification:

- Full `scripts/test.sh`: 3842 assertions green, no deprecation warnings.

Open items: A1, A4, P1-5, D2-D4.

Not checked:

- NW1 mode (`--disable-features=nw2`, `src/app/package.json`) on 0.121.0.
- Windows and macOS packaging.
- x86_64 AppImage.
- Real-desktop smoke test.
- Fork release job condition at `.github/workflows/main.yml:74`.

## Dependency scan (phase 1)

- Tool: `osv-scanner` v2.7.1, image `ghcr.io/google/osv-scanner@sha256:a70ffffc2bfd33482953e5d6b64c6fcdb30239717a07b0f0d3ab2859ce3e4cde` (pinned in `.github/workflows/dependency-scan.yml`), on `yarn.lock`.
- Result (2026-11-30): no issues found. 27 accepted advisories filtered via `osv-scanner.toml`. Lockfile unchanged.

## Round 5 (2026-11-30): phase 2 in-range dependency updates

- Baseline: `d70f46c3`
- Commits: `dce970f1` Babel 7.29, `bccfbbee` in-range build/runtime deps, `afe4dd33` bootstrap 3.4.1 + jquery ^3.7.1 resolution, `6e507e8f` built-in fetch instead of node-fetch, `fca37e34` transitive dependency refresh + `osv-scanner.toml`, `3f337e7c` release 2.6.1, `abb7ef52` UPGRADE_PLAN. Review fixes: `7e1e3ace`, `accfc3eb`.
- Version: 2.6.1
- Process: 1 Opus builder, 1 Fable reviewer (diff small, about 25 hand-written code lines), Astra security pass on the fetch and SRI hunks, 1 Jev batch (severity, real-vs-noise, fix-now, coverage fix choice).
- Code changes the updates forced:
  - `build/tasks/webpack/configurators/tests.js`: `sourceMaps: false` on the coverage babel-loader rule. With Babel 7.29 the coverage build took over 350 s and ran out of memory at 2 GB, because inject-loader's Babel 6 merges the source maps. Jev kept this over raising the heap limit (0.99).
  - `get-module-exports.js` matches `d.type` strings: webpack 5.113 moved `Harmony*Dependency` to `lib/dependencies/esm/ESM*`.
  - `terser-webpack-plugin` 5.3.17 is now a direct devDependency: webpack 5.113 dropped it and `app.js` requires it.
  - `duplex: "half"` on the asset upload: built-in fetch requires it for stream bodies.

| id | path:line | final sev | raised by | outcome |
|----|-----------|-----------|-----------|---------|
| P2-1 | `build/tasks/common/github-api.js:28` | LOW (Jev 0.68) | Fable (LOW), Astra (LOW) | fixed, 7e1e3ace: any HTTP status was returned as JSON, so a failed release create or upload was logged as success. Now throws with method, URL and status. Pre-existing. Proof: mocked fetch in Docker, old code logs "Created ... with ID undefined" on 422, new code rejects. |
| P2-2 | `build/tasks/common/deploy/github.js:80` | LOW (Jev 0.68, real 0.93) | Fable (LOW) | fixed, accfc3eb: release update sent PATCH to `/repos/{repo}/releases` without `/{id}`. Pre-existing. Proof: same mock, new code sends PATCH `/releases/42`. |
| P2-3 | `build/tasks/webpack/configurators/tests.js:68` | LOW (0.4) | Fable | rejected-noise: coverage data of all `src/app` files is identical to a baseline run at `d70f46c3`. Totals: statements 13136/14274 vs 13153/14291, functions 2304/2735 and branches 1879/2427 unchanged. |
| P2-4 | `src/app/ui/routes/application/styles/form.less:70` | LOW (0.35) | Fable | rejected-noise: the app's button rules are `html.theme-X .btn.btn-*` (specificity 0,4,1), which beats Bootstrap 3.4.1's new `.btn-*:active:focus` (0,3,0). |

Astra also checked: built-in fetch vs `node-fetch` (no finding: it drops `Authorization` on cross-origin redirects), SRI 5.1.0 config (no finding: `crossOriginLoading: "anonymous"` is set).

Verification:

- Full `scripts/test.sh`: 3842 assertions passed, i18n and production builds pass.
- P2-1 and P2-2 proved with a mocked fetch in Docker (old code wrong, new code correct).

UI check: no browser run (NW.js app). The built `vendor.css` diff was reviewed: only Bootstrap rules changed (58 new glyphicons, button state rules, `.modal-backdrop` fixed, `visibility` dropped from `.hidden`, `.tab-pane`, `.navbar-collapse`, and others). The app uses its own modals and none of the other changed components. `main.css` is identical.

Open items: A1, A4, P1-5, D3, D4, plus:

- Real GitHub asset upload with built-in fetch is not tested against GitHub.
- Manual desktop smoke test still needed (also covers the Bootstrap 3.4.1 CSS).
- Still open from phase 1: fork release job condition (`.github/workflows/main.yml:74`), `v2.6.0` and `v2.6.1` tags, NW1 mode.

## Dependency scan (phase 2)

- Tool: `osv-scanner` v2.7.1 (CI image, pinned digest) on `yarn.lock` with `osv-scanner.toml`.
- Result (2026-11-30): exit 0, 9 advisories filtered, no unused ignores.
- Removed 18 ignores that are now fixed: `@babel/core`, `@babel/helpers`, `ajv`, `bootstrap` x7, `colord`, `diff`, `jquery` x3, `nanoid`, `path-to-regexp` x2, `yaml`.
- Kept until 2027-05-31: GHSA-vxmc-5x29-h64v and new GHSA-q58r-hwc8-rm9j (Bootstrap 3.4.1 JavaScript-plugin XSS, no fixed 3.x version, the app uses only Bootstrap's CSS); GHSA-r683-j2x4-v87g (the lockfile still lists `node-fetch@^2.3.0` as the skip-dependency stub for ember-fetch); the earlier `babel-traverse`, `extract-zip`, `request`, `tough-cookie`, `uuid` entries.

## Round 6 (2026-11-30): phase 3 major dependency updates

- Baseline: `53ff27f1`
- Commits: `bc5ecc0e` less 4.9.1 + less-loader 13.1.1, `e5c4532e` css-loader 7 / babel-loader 10 / babel-plugin-istanbul 8 / istanbul-lib-source-maps 5 / grunt-webpack 8 / yaml-loader 0.9, `9bda35c8` load-grunt-config 4 + root devDependency js-yaml 4.3.2, `d0928a01` ESLint 9.39.5 flat config + eslint-webpack-plugin 5.0.3, `c91e39f3` sinon 22.1.0 + qunit 2.26.0, `a2bbaab6` entities 9, `7be91f1e` global-tld-list 1.30.0, `cda043f9` roboto-fontface 0.10.0, `5221df54` release 2.6.2, `9649af1c` UPGRADE_PLAN. Review fixes: `2be06458`, `e0bda069`, `861f80d2`.
- Version: 2.6.2
- Process: 1 Opus builder (one commit per update, full Docker suite per commit), reviewers Opus + Fable (diff 251 changed lines without `yarn.lock`), Astra on the link parser fix and unsettled calls, 2 Jev batches. 2 Astra calls, $0.031 + $0.051.
- Pre-build decisions: `eslint-webpack-plugin` 5.0.3, not 6.0.0 (Jev 0.85). `globals` pinned to 13.x (Jev 0.72, confidence 0.44; Astra 0.98). Keep the ESLint 8 lint results through the flat config (Jev 0.87).

| id | path:line | final sev | raised by | outcome |
|----|-----------|-----------|-----------|---------|
| P3-1 | `build/tasks/webpack/configurators/stylesheets-and-assets.js:48` | LOW (Jev 0.94) | Opus, Fable | rejected-noise (Jev real 0.27, fix 0.20): `lessLogAsWarnOrErr: false` restores the less-loader 11 behaviour. Less warnings still print as logger lines. Only remaining warning: `&:extend` in `radio-buttons/styles.less:22`. Reason now in `UPGRADE_PLAN.md`. |
| P3-2 | `UPGRADE_PLAN.md:62` | LOW | Opus, Fable | fixed, `9649af1c`: plan said `math: "always"`, code uses `"parens"` (less 3.13.1 `strictMath: true` = legacy strict = parens; byte-identical CSS). |
| P3-3 | `build/tasks/webpack/configurators/stylesheets-and-assets.js:52` | LOW (Jev 0.70) | Fable | rejected-noise (real 0.15, fix 0.13): `relativeUrls` alias and `noIeCompat` CLI flag. Pre-existing, CSS identical. |
| P3-4 | `package.json:78` | LOW (Jev 0.98) | Fable | fixed in docs, `9649af1c`: root devDependency `js-yaml` is imported by no file. It keeps js-yaml 4 hoisted for `js-yaml-js-types` (load-grunt-config 4). Reason now in `UPGRADE_PLAN.md`. Jev real 0.34, fix 0.41. |
| P3-5 | `src/app/utils/linkparser.js:22` | LOW (Astra; Jev unsettled, confidence 0.46) | Fable | fixed, `e0bda069`: the punycode / lower-case TLD branch was redundant. `isTld()` accepts upper case and `xn--`. |
| P3-6 | `src/app/utils/linkparser.js:24,39` | HIGH (Jev 0.78; Astra MEDIUM) | main session during verification | fixed, `e0bda069`. Pre-existing: `punycode.toUnicode()` throws `RangeError: Invalid input` on malformed `xn--` labels (e.g. `xn--zz.com`), so Twitch titles or descriptions with such text made `parseString()` throw while rendering embedded links. The TLD is now checked by `isTld()` alone, and a netloc that fails to decode stays plain text. Two tests added. Proof: old code + new tests gives `Died on test #6: Invalid input`, 1 failed; fixed code 3844 passed. Astra: fix correct 0.99. |
| P3-7 | `yarn.lock` (glob 10.5.0, GHSA-3g3m-2fjr-6pw4) | LOW (advisory MODERATE; project LOW per Jev and Astra) | osv-scanner | fixed, `861f80d2`: resolution `babel-plugin-istanbul/test-exclude` ^8.0.0 gives glob 13.0.7. Advisory published 2026-10-30; it came in with babel-plugin-istanbul 8 via test-exclude 7. |
| P3-8 | `yarn.lock` (minimatch 10.2.6, GHSA-g3hv-75wg-m249) | LOW | osv-scanner | won't fix, ignored until 2027-05-31 (`861f80d2`): fixed only in 11.x, which test-exclude 8 and glob 13 do not accept. A nested yarn resolution did not apply and left an orphan lock entry, now removed. Jev picked resolutions (0.79), Astra picked ignore; the outcome is the hybrid. |
| P3-9 | `osv-scanner.toml` | LOW | osv-scanner warning | fixed, `2be06458`: `ignoreUntil` is deprecated, renamed to `effectiveUntil` (Jev 0.64, Astra 0.99). |

Verification:

- Every builder commit had a full `scripts/test.sh` run green: 3842 assertions, 0 webpack warnings, 0 deprecation warnings.
- Final tree: full `scripts/test.sh` 3844 assertions passed, 0 warnings, `webpack:i18n` and `webpack:prod` pass.
- Built CSS is byte-identical to baseline apart from the banner. roboto-fontface changes only the 5 woff2 binaries, same paths.
- Coverage identical per file except `linkparser` (source 44/44 statements, 18/18 branches, still 100%).
- ESLint non-vacuity proof: a single quote injected in `linkparser.js` makes the prod build exit 3 with exactly `1:33 error Strings must use doublequote`.
- `scripts/check-version.sh`: exit 0 (2.6.2). `yarn check --integrity`: folder in sync.
- P3-6 proved with old code + new tests (fails) and fixed code (passes).

Open items: A1, A4, P1-5, D3, D4, plus:

- Roboto 0.10 fonts not checked visually in the app.
- yarn marks `eslint` 9.39.5 as no longer supported. ESLint 10 needs Babel 8, which Ember 3.x blocks.
- `radio-buttons/styles.less:22` Less extend warning remains.

## Dependency scan (phase 3)

- Tool: `osv-scanner` v2.7.1, same pinned image digest as phase 1, on `yarn.lock`.
- Result (2026-11-30): before fixes 3 MODERATE (P3-7, P3-8). After fixes: no issues found, 10 ignore entries in `osv-scanner.toml`.

## Round 7 (2026-12-01): fork release job

- Baseline: `17e30d03`
- Commits: `c5ccc509` release job runs in `maxysoft/streamlink-twitch-gui`, `99597bc0` yauzl 3.4.0 resolution, `2d4b01c1` deploy checksums guard, `fefc232c` release 2.6.3 (tagged, release job failed at the AppImage, not published), `53d97a0d` AppImage on the current buildenv image, `ca22aaf2` release 2.6.4
- Version: 2.6.4. Tags `v2.6.3` (`fefc232c`) and `v2.6.0` (`d70f46c3`), `v2.6.1` (`53ff27f1`), `v2.6.2` (`c5ccc509`) pushed.
- Process: main session fixes, 2 Fable reviews (diffs of 99 and 46 lines), no arbiter, Jev or Astra (no finding above MEDIUM, no security-sensitive hunk).

| id | path:line | final sev | raised by | outcome |
|----|-----------|-----------|-----------|---------|
| R7-1 | `yarn.lock` (yauzl 2.10.0 via extract-zip 1.7.0) | HIGH | CI run of tag `v2.6.2` | fixed, `99597bc0`: unpacking `nwjs-v0.121.0-win-ia32.zip` stalls at the 2nd entry on Node 26. The event loop empties, so `dist:all` exits 0 with nothing built. Reproduced in Docker; extract-zip 2.0.1 on yauzl 2.10 stalls too, yauzl 3.4.0 unpacks all 477 entries. |
| R7-2 | `build/tasks/common/deploy/github.js:15` | MEDIUM | main session | fixed, `2d4b01c1`: deploy published release `v2.6.2` with zero assets. Now requires the `-checksums.txt` file, which `dist:all` writes last (guard widened from "empty list" per Fable finding). |
| R7-3 | `build/tasks/common/deploy/github.js:47` | LOW | Fable | deferred: pre-existing, `getDistFileStreams` silently skips non-regular or unreadable files. |
| R7-4 | `build/tasks/configs/appimage.js:6` | HIGH | CI run of tag `v2.6.3` | fixed, `53d97a0d`: pinned `appimage-buildenv-x86_64` digest pruned upstream (`manifest unknown`). All remaining tags are AlmaLinux 8 without `appimagetool`; the AppImage is now `mksquashfs -comp zstd` + the image's type 2 runtime, as upstream streamlink does. |
| R7-5 | `build/tasks/configs/appimage.js:10` | MEDIUM | Fable | fixed, `53d97a0d`: the libatomic dependency named a live-repo version. A bare name also upgrades (`best=True`), so it now names the preinstalled `libatomic-8.5.0-29.el8_10.alma.1`, covered by the image digest. |
| R7-6 | `build/resources/appimage/build.sh:111` | LOW | Fable | fixed, `53d97a0d`: `appimagetool` wrote `X-AppImage-Version`; now in the desktop file directly. |
| R7-7 | `build/resources/appimage/build-docker.sh:55` | LOW | Fable | won't fix: zstd squashfs can't be read by tools that only read gzip images. The image's mksquashfs has no gzip. Noted in the CHANGELOG. |
| R7-8 | `build/resources/appimage/build-docker.sh:43` | LOW | Fable | deferred: pre-existing, the license loop finds no files for el8 libatomic. GCC runtime licenses exist in the image under `/usr/share/licenses/libgcc/`. |

Verification (Docker, Node 26.12.1):

- `nwjs:win32` and `nwjs:win64` unpack all 476 files, then stop at `spawn wine ENOENT` (no Wine in the local test image; the CI release job installs it). `nwjs:osx64` (19 executables) and `nwjs:linux64` build.
- Deploy dry run: empty dist and packages without checksums fail with exit 1 on the new code and pass with exit 0 on the old code. A full set with checksums passes and uploads 2 files.
- Full `test:coverage` 3844 assertions passed, `webpack:i18n` and `webpack:prod` pass, `scripts/check-version.sh` 2.6.3, `yarn check --integrity` in sync.
- `osv-scanner` v2.7.1 (pinned digest) on `yarn.lock`: no issues found, 10 filtered.
- AppImage: real `build.sh` with the new digest, rc=0. The AppImage unpacks with `--appimage-extract`, has magic `41 49 02`, `X-AppImage-Version=v2.6.4`, bundled `libatomic.so.1` identical to the image's preinstalled copy, and 0 missing libs under `ldd`. `appstreamcli validate-tree` passed; `appstream-util` was stubbed locally (CI installs it). Fable: `mksquashfs` output is byte-identical across runs with `SOURCE_DATE_EPOCH`.

Open: the empty `v2.6.2` GitHub release was deleted (tag kept). `get-dependencies.sh` still uses yum-utils `repoquery` flags. The Windows packaging with Wine and the asset upload run only on CI: the `v2.6.3` run built every package and both installers before failing at the AppImage.
