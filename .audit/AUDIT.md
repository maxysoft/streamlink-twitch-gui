# Audit

- Date: 2026-11-30
- Baseline: `35859bf3` (identical to `streamlink/streamlink-twitch-gui` master)
- Fix commits (phase 0): 2b6197f7, 773b85ef, e194cdf6, c372b9a6
- Version: 2.5.3 (phase 0 is CI-only, no shipped artifact changed). Latest round: Round 23 (2026-12-06), version 3.0.0-beta.1 on branch `tauri` (phase 5 cutover), latest commit `73e7d772`. The NW.js app on master stays at 2.7.3.
- Process: update check only, no code changed. Outdated check with `npm-check-updates` 17.1.14, CVE scan with `osv-scanner` v2.2.4, both in Docker.

## Findings

| id | path | severity | outcome |
|----|------|----------|---------|
| D1 | `build/tasks/configs/nwjs.js` | HIGH | fixed, 058d2cfa: NW.js 0.121.0 (Chromium 158, Node 26.12.1) on every target, phase 1. Was 0.83.0, whose browser CVEs shipped with every build. |
| D2 | `yarn.lock` (`jquery@3.3.1`, from `ember-source@3.7.1`) | MEDIUM | fixed, afe4dd33, phase 2: resolution `jquery ^3.7.1`. Was open: XSS advisories, fixed in 3.4.0/3.5.0. Bundled into the app. Reachable only where jQuery parses untrusted HTML. |
| D3 | `package.json` (`bootstrap@3.3.1`) | LOW | accepted, not reachable (styles only), `osv-scanner.toml` reason 0417aa01. Partly fixed in phase 2 (afe4dd33, Bootstrap 3.4.1); GHSA-vxmc-5x29-h64v and GHSA-q58r-hwc8-rm9j have no fixed 3.x version. XSS advisories affect Bootstrap's JS plugins; the app uses its styles only. |
| D4 | `yarn.lock` build-time deps | LOW | open (no fix upstream, accepted with expiry), phase 2 (fca37e34) fixed `@babel/core`, `@babel/helpers`, `ajv`, `colord`, `diff`, `nanoid`, `path-to-regexp`, `yaml`. Remaining: GHSA-r683-j2x4-v87g (`node-fetch@^2.3.0` stub for ember-fetch), the babel-traverse, extract-zip, request, tough-cookie and uuid entries. Originally: `babel-traverse@6.26.0` (critical, no fix), `extract-zip@1.7.0`, `request@2.88.0`, `node-fetch@1.1.0`, `uuid@3.3.2`, `tough-cookie@2.4.3`, `nanoid@3.3.16`, `@babel/helpers@7.14.0`, `ajv`, `colord`, `diff`, `path-to-regexp`, `yaml`. Build and test tooling only, not shipped. |

## Supply chain gaps

- Fixed: `ember-localstorage-adapter` is now pinned to commit `8fa257a5` (2b6197f7). It was a GitHub branch (`#update-ember-latest`).
- Fixed: weekly `osv-scanner` workflow added (e194cdf6). CI had no scheduled job. Dependabot is configured.
- Fixed: version 2.5.3 was unchanged since 2024-11-04 although dependency and toolchain bumps landed. Versions are bumped every release since 2.6.0; now 2.7.0. `scripts/check-version.sh` now runs in CI (e194cdf6).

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
| A1 | `scripts/test.sh:23-37` | LOW | Astra (arbiter ADJUST from MEDIUM; Jev LOW, fix-now 0.17) | fixed, b11bbcd9, f6f928c1, 97806089 (was deferred): `scripts/test.sh` now runs as the host uid on rootful Docker, with rootless detection. Was: workload runs as root in the container. A writable bind mount is not a sandbox whatever the uid, and `-u` breaks rootless. |
| A2 | `scripts/test.sh:17,25-27` | MEDIUM | Astra (arbiter, Jev) | fixed, 773b85ef: lock was per checkout but `node_modules` volume shared. Lock `stgui-test.lock` now in the git common dir, per-checkout volume `stg-node-modules-<hash>`, timeout message added. Jev fix-now 0.35 unsettled; Astra fix_now 0.99, per-checkout 0.97. |
| A3 | `.github/workflows/main.yml` | LOW | Astra | fixed, c372b9a6: pre-existing test job had no explicit token permissions. Now `permissions: contents: read`. Jev 0.55 unsettled; Astra fix_now 0.95. |
| A4 | `scripts/test.Dockerfile` | LOW | Astra | fixed, 80d64ef1 (was deferred): apt packages are pinned to a snapshot. Was: apt packages not snapshot-pinned. Local test image only, base pinned by digest. Jev fix-now 0.25. |

Verification:

- `scripts/test.sh` (Docker, `node:26.12.1-bookworm`) after fixes: frozen-lockfile install on a fresh volume, 3835 assertions passed, `webpack:i18n` and `webpack:prod` done, 64 s.
- `scripts/check-version.sh`: exit 0. Exit 1 with version changed to 9.9.9 (non-vacuous).

Open items: A1, A4, P1-5, D2-D4. CI workflows in the fork run only after Actions are enabled in the fork settings. Update 2026-12-05: A1, A4, P1-5 fixed in Round 9.
 Update 2026-12-05: A1, A4, P1-5 fixed in Round 9.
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
| P1-5 | `src/app/utils/node/http/HttpServer.js:45` | LOW (Jev) | Opus | fixed, c7c09a8e, ab7141f6, 50467249 (was deferred): loopback-only bind, listen confirmed before the browser opens, `::1` bind errors other than missing IPv6 fail closed. Was: pre-existing, `listen( port )` binds all interfaces. Worst case aborts sign-in (state blocks token injection). Planned fix: reject non-loopback `req.socket.remoteAddress` in `handleRequest`. Jev fix-now 0.38. |
| P1-6 | `src/app/utils/node/http/getRedirected.js` | LOW (Jev) | Astra | fixed, e231f73f: `getRedirected` followed https to http redirects. Only caller is the notification icon download. Jev LOW 0.94, fix-now 0.52. Astra final look: closed. |

Verification:

- Full `scripts/test.sh`: 3842 assertions green, no deprecation warnings.

Open items: A1, A4, P1-5, D2-D4. Update 2026-12-05: A1, A4, P1-5 fixed in Round 9.
 Update 2026-12-05: A1, A4, P1-5 fixed in Round 9.
Not checked:

- NW1 mode (`--disable-features=nw2`, `src/app/package.json`) on 0.121.0. Update 2026-12-06: broke Windows startup, fixed in Round 12.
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

Open items: A1, A4, P1-5 (fixed in Round 9), D3, D4, plus:
 Update 2026-12-05: A1, A4, P1-5 fixed in Round 9.
- Real GitHub asset upload with built-in fetch is not tested against GitHub.
- Manual desktop smoke test still needed (also covers the Bootstrap 3.4.1 CSS).
- Still open from phase 1: fork release job condition (`.github/workflows/main.yml:74`), `v2.6.0` and `v2.6.1` tags, NW1 mode (fixed in Round 12).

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

Open items: A1, A4, P1-5 (fixed in Round 9), D3, D4, plus:
 Update 2026-12-05: A1, A4, P1-5 fixed in Round 9.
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
| R7-3 | `build/tasks/common/deploy/github.js:47` | LOW | Fable | fixed, afab39f8 (was deferred): pre-existing, `getDistFileStreams` silently skips non-regular or unreadable files. |
| R7-4 | `build/tasks/configs/appimage.js:6` | HIGH | CI run of tag `v2.6.3` | fixed, `53d97a0d`: pinned `appimage-buildenv-x86_64` digest pruned upstream (`manifest unknown`). All remaining tags are AlmaLinux 8 without `appimagetool`; the AppImage is now `mksquashfs -comp zstd` + the image's type 2 runtime, as upstream streamlink does. |
| R7-5 | `build/tasks/configs/appimage.js:10` | MEDIUM | Fable | fixed, `53d97a0d`: the libatomic dependency named a live-repo version. A bare name also upgrades (`best=True`), so it now names the preinstalled `libatomic-8.5.0-29.el8_10.alma.1`, covered by the image digest. |
| R7-6 | `build/resources/appimage/build.sh:111` | LOW | Fable | fixed, `53d97a0d`: `appimagetool` wrote `X-AppImage-Version`; now in the desktop file directly. |
| R7-7 | `build/resources/appimage/build-docker.sh:55` | LOW | Fable | won't fix: zstd squashfs can't be read by tools that only read gzip images. The image's mksquashfs has no gzip. Noted in the CHANGELOG. |
| R7-8 | `build/resources/appimage/build-docker.sh:43` | LOW | Fable | fixed, 16221b16 (was deferred): pre-existing, the license loop finds no files for el8 libatomic. GCC runtime licenses exist in the image under `/usr/share/licenses/libgcc/`. |

Verification (Docker, Node 26.12.1):

- `nwjs:win32` and `nwjs:win64` unpack all 476 files, then stop at `spawn wine ENOENT` (no Wine in the local test image; the CI release job installs it). `nwjs:osx64` (19 executables) and `nwjs:linux64` build.
- Deploy dry run: empty dist and packages without checksums fail with exit 1 on the new code and pass with exit 0 on the old code. A full set with checksums passes and uploads 2 files.
- Full `test:coverage` 3844 assertions passed, `webpack:i18n` and `webpack:prod` pass, `scripts/check-version.sh` 2.6.3, `yarn check --integrity` in sync.
- `osv-scanner` v2.7.1 (pinned digest) on `yarn.lock`: no issues found, 10 filtered.
- AppImage: real `build.sh` with the new digest, rc=0. The AppImage unpacks with `--appimage-extract`, has magic `41 49 02`, `X-AppImage-Version=v2.6.4`, bundled `libatomic.so.1` identical to the image's preinstalled copy, and 0 missing libs under `ldd`. `appstreamcli validate-tree` passed; `appstream-util` was stubbed locally (CI installs it). Fable: `mksquashfs` output is byte-identical across runs with `SOURCE_DATE_EPOCH`.

Open: the empty `v2.6.2` GitHub release was deleted (tag kept). `get-dependencies.sh` still uses yum-utils `repoquery` flags. Fixed 2026-12-05: `get-dependencies.sh` repoquery flags (cce9c4ce), R7-3 (afab39f8), R7-8 (16221b16). The Windows packaging with Wine and the asset upload run only on CI: the `v2.6.3` run built every package and both installers before failing at the AppImage.

## Round 8 (2026-12-05): whole-repo code audit (ponytail-audit)

- Baseline: `18188a36` (2.6.4). No code changed, report only. No version bump (audit notes only).
- Process: 6 reviewers (exec + net-data: Opus and Fable each; ui-app and build-ci: Fable), 1 Opus arbiter on 11 disputed findings, 1 Astra call (7 security findings, cost $0.0621), 1 Jev batch (170 questions, model jev-1.14.0).
- E1 proven in Docker: real `Substitution.js` + streamlink 8.6.3 `shlex.split` produce a separate player token `--input-commands=run touch /tmp/pwned` from a crafted title `x\" --input-commands='run touch /tmp/pwned' --title=\"`.
- Machine checks: `test:coverage` 3844 assertions passed, 0 failed (Docker, Node 26.12.1, NW.js 0.121.0); `webpack:i18n` + `webpack:prod` pass; `scripts/check-version.sh` 2.6.4 OK.

| id | path:line | final sev | raised by | report # | outcome |
|----|-----------|-----------|-----------|----------|---------|
| E1 | `src/app/utils/parameters/Substitution.js:9` | CRITICAL | exec Opus+Fable; Astra HIGH | 1 | fixed, e9d85c18, 2b96eb03: Stream title (set by any streamer) injects extra media-player options. |
| E2 | `src/app/services/streaming/launch/index.js:109` | MEDIUM | exec Opus+Fable | 9 | fixed, 59850835, 01f00887, d305b3ed, 677cc96d: onStreamSuccess runs again after every quality change. |
| E3 | `src/app/ui/components/modal/modal-streaming/component.js:132` | MEDIUM | exec Opus+Fable | 10 | fixed, 59850835, 01f00887: Double-click Restart (or Enter twice) during ~1 s re-validation launches two streamlink+player pairs. |
| E4 | `src/app/services/streaming/service.js:318` | MEDIUM | exec Fable | 9 | fixed, 59850835, 01f00887: refreshStream timer chain started per success and never cancelled (N quality changes -> N+1 reloads.... |
| E5 | `src/app/utils/StreamOutputBuffer.js:25` | LOW (arbiter + Jev) | exec Fable+Opus | - | fixed, c2a17fd6: Size limit checked on buffer+whole chunk before splitting. |
| E6 | `src/app/services/streaming/cache/item.js:11` | MEDIUM | exec Fable+Opus | 5 | fixed, ee827cff: fs.watch() throws synchronously outside any try (ENOSPC when inotify watches run out, ENOENT for a.... |
| E7 | `src/app/services/streaming/service.js:140` | LOW | exec Fable | 9 | merged into E2/E4, fixed with them, 59850835, 01f00887 (arbiter: test gap, not separate bug): Stream launch flow (launchStream, onStreamSuccess, onStreamEnd, refreshStream) has 1% test coverage. |
| E8 | `src/app/utils/node/fs/download.js:42` | MEDIUM | exec Opus+Fable, net-data Opus+Fable | 15 | fixed, dc918593, bd308b93: When the HTTP request fails, finally throws TypeError (incomingMessage undefined) that hides the real error. |
| E9 | `src/app/services/chat/service.js:86` | MEDIUM | exec Opus+Fable | 12 | fixed, fd6dadc8: A rejected chat-provider setup promise stays cached until settings change. |
| E10 | `src/app/utils/node/fs/which.js:18` | LOW | exec Opus+Fable | - | fixed, f6c3e337: Windows paths typed with forward slashes are not found. |
| E11 | `src/app/services/streaming/provider/find-pythonscript-interpreter.js:9` | MEDIUM | exec Opus+Fable | - | fixed, 99509184: Shebang with arguments (Fedora '#!/usr/bin/python3 -sP') is not parsed. |
| E12 | `src/app/services/streaming/launch/index.js:50` | MEDIUM | exec Fable | - | fixed, 59850835, 01f00887: Listens to 'exit' not 'close' (last output lines can be lost). |
| E13 | `src/app/init/instance-initializers/nwjs/parameters.js:77` | LOW | exec Fable | - | fixed, 0b31a5bc: --launch CLI parameter. |
| E14 | `src/app/utils/getStreamFromUrl.js:1` | MEDIUM | exec Fable | - | fixed, 56c583c2: Twitch URLs with a query string or trailing slash are not recognised as channels. |
| E15 | `src/app/services/streaming/errors.js:53` | LOW | exec Fable | 19 | fixed, 6419341a: Dead code. |
| E16 | `src/app/utils/parameters/Substitution.js:11` | LOW | exec Fable | - | fixed, e9d85c18: Unquoted-token escape /./g works per UTF-16 unit and splits emoji surrogate pairs in titles. |
| E17 | `src/app/services/streaming/spawn.js:26` | HIGH per Jev 0.74 / LOW per Astra 0.98; main verified the app never passes the token itself (only user-added custom params) and debug level is default only in debug builds | exec Opus; Astra LOW | 18 | fixed, 4d8bc448, ba643e3a: Debug log writes full argv, including an OAuth token the user put in custom --twitch-api-header. |
| E18 | `src/app/services/streaming/provider/validate.js:72` | MEDIUM | exec Opus | - | fixed, c2a17fd6: Any extra stderr line (e.g. |
| N1 | `src/app/ui/routes/team/info/template.hbs:3` | CRITICAL | net-data Opus+Fable; Astra HIGH | 2 | fixed, 500a8723, 04a5da0d: Twitch team 'info' HTML (written by team owners) rendered raw with {{{ }}} in the.... |
| N2 | `src/app/services/nwjs.js:67` | HIGH | net-data Opus+Fable, ui Fable; Astra MEDIUM | 3 | fixed, e5af0a0e, 61a43d81: openBrowser passes any URL scheme to Shell.openExternal. |
| N3 | `src/app/ui/routes/team/members/route.js:30` | MEDIUM | net-data Opus+Fable | 8 | fixed, 450997b0: .filter(Boolean) runs on promises, not results. |
| N4 | `src/app/services/notification/polling.js:130` | MEDIUM | net-data Opus+Fable | 6 | fixed, 7cc29f9b, 2dc938cf: After 3 failed polls reset() clears the notification cache. |
| N5 | `src/app/services/notification/dispatch.js:42` | MEDIUM | net-data Opus+Fable | 7 | fixed, 7cc29f9b, 2dc938cf: One failed user load or icon download rejects Promise.all. |
| N6 | `src/app/services/auth/service.js:183` | LOW (Jev 0.49 weak; arbiter + Astra LOW) | net-data Opus+Fable; Astra LOW | - | fixed, c7c09a8e, ab7141f6, 6eb8e466: Token never validated (oauth2/validate) at start or hourly, no 401 handling. |
| N7 | `src/app/utils/node/http/HttpServer.js:43` | MEDIUM | net-data Opus+Fable | - | fixed, c7c09a8e: No server 'error' listener. |
| N8 | `src/app/services/auth/service.js:101` | MEDIUM | net-data Opus+Fable | - | fixed, c7c09a8e: 1 s socket timeout closes the /token connection while the app waits for Twitch. |
| N9 | `src/app/services/notification/polling.js:49` | MEDIUM | net-data Opus+Fable | - | fixed, 7cc29f9b, 2dc938cf: Pause/unpause while a poll request runs starts a second polling loop for the rest of.... |
| N10 | `src/app/services/auth/service.js:193` | LOW (Jev weak; both reviewers LOW) | net-data Opus+Fable | - | fixed, c7c09a8e: Manual token login skips the scope check but stores the full expected scope list as.... |
| N11 | `src/app/services/auth/service.js:85` | LOW (Jev weak) | net-data Fable | - | fixed, c7c09a8e: Sign-out does not revoke the token at Twitch. |
| N12 | `src/app/services/auth/service.js:116` | LOW (Jev weak; same root as P1-5) | net-data Opus | - | fixed, c7c09a8e: Any web page in the user's browser can send /token with a wrong state and.... |
| N13 | `src/app/utils/linkparser.js:157` | LOW | net-data Opus | - | fixed, 53aa11f6: After a match that is not a real domain (e.g. |
| N14 | `src/app/services/notification/polling.js:174` | MEDIUM | net-data Fable | - | fixed, 7cc29f9b, 2dc938cf: Pagination stops at a short page even when Helix returns a cursor. |
| N15 | `src/app/utils/linkparser.js:2` | LOW | net-data Fable | 20 | fixed, 4909ea0f: punycode npm dependency replaceable by Node url.domainToUnicode. |
| N16 | `src/app/utils/node/fs/download.js:28` | LOW | net-data Opus | - | fixed, 6419341a: 'unpipe' listener on the wrong stream never fires (dead). |
| U1 | `src/app/ui/components/selectable-text/component.js:29` | MEDIUM | ui Fable | 11 | fixed, 652eae19: 'Copy selection' context menu never copies. |
| U3 | `src/app/ui/routes/-mixins/routes/infinite-scroll/index.js:154` | MEDIUM | ui Fable | - | fixed, b6b19b66, 2f21a6ee, 2a088e7c: Stale in-flight page fetch after refresh or new search overwrites pagination cursor, hasFetchedAll, isFetching of.... |
| U4 | `src/app/init/instance-initializers/nwjs/window.js:14` | LOW | ui Fable | - | fixed, 08e2e464, c50b5ec8, a5de4cd0, 64bc1de6, a324fa28: Screen list cached at module load. |
| U5 | `src/app/init/instance-initializers/nwjs/window.js:124` | LOW | ui Fable | - | fixed, 08e2e464, c50b5ec8: 'restore' after un-minimize saves maximized:false. |
| U6 | `src/app/init/instance-initializers/nwjs/window.js:136` | LOW | ui Fable | - | fixed, 08e2e464, c50b5ec8: displayBoundsChanged resets maximized (-8,-8 on Windows) or partly off-screen windows. |
| U7 | `src/app/services/nwjs.js:79` | LOW | ui Fable | - | fixed, e5af0a0e: minimize() toggles taskbar state. |
| U8 | `src/app/ui/routes/settings/channels/controller.js:33` | MEDIUM | ui Fable | - | fixed, 3dcd888c: Erased channel settings not removed from 'all'. |
| U9 | `src/app/ui/components/quick/quick-bar/component.js:45` | MEDIUM | ui Fable | 17 | fixed, f0a0c005: Misplaced paren. |
| U10 | `src/app/ui/components/list/infinite-scroll/component.js:43` | LOW | ui Fable | - | fixed, 33a89239: _contentLength never raised. |
| U11 | `src/app/ui/components/helper/-from-now.js:8` | MEDIUM | ui Fable | - | fixed, 1265a71c: Timer not cleared on recompute. |
| U12 | `src/app/ui/routes/settings/languages/route.js:30` | LOW | ui Fable | - | rejected-noise: Ember Route.deactivate base hook is empty; Jev real 0.33: deactivate() lacks _super. |
| U13 | `src/app/ui/routes/channel/settings/route.js:37` | MEDIUM | ui Fable | - | fixed, a3b4e334: Window focus refresh pops the confirm modal on dirty edits. |
| U14 | `src/app/init/instance-initializers/application.js:31` | LOW | ui Fable | - | fixed, ce8e0c36: Mouse back/forward uses e.buttons in mouseup (0 at release). |
| U15 | `src/app/ui/components/helper/bool-and.js:4` | LOW | ui Fable | 19 | fixed, 7298a4dd: 7 unused template helpers. |
| U16 | `src/app/ui/components/stream/stream-preview-image/component.js:70` | LOW | ui Fable | - | fixed, 205426b4: Click dispatch (launch/open) untested, 2% coverage. |
| B1 | `build/tasks/common/deploy/github.js:71` | MEDIUM | build Fable | 13 | fixed, afab39f8, b53008eb, a5f0b1e8: Release created published before uploads. |
| B2 | `.github/workflows/main.yml:92` | MEDIUM (Astra MEDIUM, arbiter LOW, Jev MEDIUM 0.48 weak: disagreement shown to user) | build Fable; Astra MEDIUM | 14 | fixed, b3f1b786, f03b9da8: Release (and test) jobs use yarn install --pure-lockfile, which does not fail on yarn.lock drift. |
| B3 | `.github/workflows/main.yml:81` | MEDIUM (Astra, folded with B2) | build Fable; Astra MEDIUM | 14 | fixed, b3f1b786, f03b9da8: Release job checkout keeps the contents:write token (no persist-credentials. |
| B4 | `build/resources/installer/installer.nsi:63` | HIGH | build Fable; Astra MEDIUM | 4 | fixed, 7f62cf0c: Installer finish page 'Launch' starts the app elevated. Over-the-shoulder UAC still elevated, see Round 9 D4. |
| B5 | `build/tasks/configs/template.js:38` | LOW | build Fable | - | fixed, 75d99c0c: package.json homepage still upstream. |
| B6 | `build/tasks/webpack/configurators/stylesheets-and-assets.js:94` | LOW | build Fable | - | fixed, 83ba9bb5: arch === 'win32' never true. |
| B7 | `build/resources/archive/zip.sh:48` | MEDIUM | build Fable | - | fixed, 904af2d5: zip updates an existing archive. |
| B8 | `build/resources/linux/add-menuitem.sh:20` | LOW | build Fable | - | fixed, 73d53117: Unquoted Exec= path. |
| B9 | `.github/workflows/main.yml:89` | MEDIUM | build Fable | - | fixed, b3f1b786: git show %ct on an annotated tag prints two lines and breaks GITHUB_ENV (current tags.... |
| B10 | `.github/workflows/main.yml:93` | MEDIUM | build Fable | - | fixed, b3f1b786: apt-get install without fresh apt-get update. |
| B11 | `build/tasks/configs/deploy.js:15` | MEDIUM | build Fable | 16 | fixed, 899ac498: main verified CI step 'Version check' (main.yml:31-33) exits 1, against the warn-only version rule: Tag vs package.json version never compared before deploy. |
| B12 | `build/tasks/webpack/configurators/code-quality.js:11` | LOW | build Fable | - | fixed, addf2c6a: build/tasks/** and Gruntfile.js never linted. |
| B13 | `build/tasks/custom/run.js:23` | LOW | build Fable | 19 | not-a-bug: the `run` task is the manual dev entry point (`grunt run:dev|prod|debug`); nw-builder 3.5.7 implements run/argv/stdout events. clean:tmp_debug IS used by build:debug alias (aliases.yml:10): Dead. |
| B14 | `build/tasks/webpack/configurators/nwjs.js:20` | LOW | build Fable | - | fixed, 3b7c3efe: Dead webpack options. |

Open items: see Round 9.

Disagreements: B2 (Astra MEDIUM vs arbiter LOW); E17 (Jev HIGH vs Astra LOW).

## Round 9 (2026-12-05): fix all open audit items

- Baseline: `fceb7685`
- Version: 2.7.0, release commit `1ccf3840`.
- Process: 4 Opus builders in worktrees (exec, net-data, ui-app, build-ci) and 1 Sonnet risk hunter. 8 reviewers (Opus and Fable per area). 1 Opus arbiter on 9 findings. 3 Astra calls on security hunks and 1 last look. 3 Jev batches. Fix round by 1 Opus and 3 Sonnet builders.
- User decisions: allowlist sanitizer for team HTML; token validation, sign-out and revoke; fork homepage; A1 with rootless detection; keep the explorer.exe installer launch.
- Machine checks (final, master 50467249, Docker, Node 26.12.1, NW.js 0.121.0): `scripts/test.sh` exit 0: ESLint on build/tasks clean, `test:coverage` 4275 assertions passed (baseline 3844), `webpack:i18n` + `webpack:prod` pass; `scripts/check-version.sh` 2.7.0 OK; no root-owned files left in the checkout after the first run as host uid.

| id | path:line | final sev | raised by | outcome |
|----|-----------|-----------|-----------|---------|
| D1 | `build/tasks/common/deploy/github.js:90` | MEDIUM | build Opus+Fable (Jev fix 0.90) | fixed, b53008eb: re-run after a partial upload got 422 on every asset. Existing assets are deleted first. |
| D2 | `.github/workflows/main.yml:25` | LOW | build Opus (Jev real 0.70, fix 0.81) | fixed, f03b9da8: test job checkout kept the token. |
| D3 | `scripts/test.sh:42` | LOW | build Opus (Jev real 0.65, fix 0.74) | fixed, f6f928c1: root-owned leftovers in the checkout. |
| D4 | `build/resources/installer/installer.nsi:139` | LOW | build Fable; Astra LOW | won't fix: user kept the explorer.exe launch. With over-the-shoulder UAC the app still runs under the admin account. No regression. Jev real 0.49 / fix 0.12 vs Astra fix-now 0.93: product call, user decided. |
| D5 | `scripts/test.sh:40-46` | MEDIUM (Jev 1.04) | Astra MEDIUM (arbiter LOW, F8) | fixed, 97806089: pre-pass chown narrowed to uid 0 files in the checkout. |
| A1 | `src/app/services/streaming/service.js:199` | LOW | stream Opus+Fable | fixed, d305b3ed, 677cc96d: stale child output after a launch ended threw TypeError. |
| A2 | `src/app/services/streaming/service.js:200` | LOW | stream Opus | fixed, 677cc96d: watching gate also skipped closing the modal and hiding the GUI. |
| A3 | `src/app/utils/parameters/Substitution.js` | HIGH (Jev 1.53; arbiter MEDIUM, F3) | Astra HIGH | fixed, 2b96eb03: backslash before a placeholder in a user template. Template is tokenized, each token quoted whole. |
| A4 | `src/app/utils/parameters/Substitution.js` | MEDIUM (Jev 1.13; arbiter LOW, F4) | Astra HIGH | fixed, 2b96eb03: standalone `{title}` in option position. |
| A5 | `src/app/services/streaming/spawn.js:7` | MEDIUM (Jev 0.97; arbiter LOW, F5) | Astra MEDIUM, stream Fable LOW | fixed, ba643e3a: debug redaction missed `--http-query-param` and proxy userinfo. |
| A6 | `src/app/utils/node/fs/download.js` | MEDIUM (Jev 0.63) | builder observation | fixed, bd308b93: WriteStream never closed on a failed download. |
| B1 | `src/app/utils/sanitizeHtml.js:30,67` | MEDIUM (Jev 0.96; arbiter MEDIUM, F2) | net Fable MEDIUM, Opus LOW | fixed, 04a5da0d: DOM clobbering made the sanitizer throw or blank the team page. |
| B2 | `src/app/services/notification/polling.js:158` | LOW | net Fable | fixed, 2dc938cf: failed first poll lost firstRun and flooded notifications. |
| B3 | `src/app/services/notification/polling.js:232` | LOW | net Fable | fixed, 2dc938cf: getChannelSettings failure dropped the notification in blacklist mode. |
| B4 | `src/app/services/notification/polling.js:175` | LOW | net Opus | deferred (Jev fix-now 0.45): pre-existing, query cap hit with a cursor treats the list as complete. |
| B5 | `src/app/services/auth/service.js:150-190` | HIGH (Jev 1.52; arbiter MEDIUM, F6) | Astra HIGH | fixed, ab7141f6, 6eb8e466: browser opened before the local servers listened. |
| B6 | `src/app/services/nwjs.js` | LOW | Astra | fixed, 61a43d81: openBrowser passed the original string, not the parsed `.href`. |
| B7 | `src/app/services/auth/service.js` | LOW | Astra | won't fix: user chose fire-and-forget token revoke. Jev real 0.49, fix-now 0.19. |
| B8 | `src/app/ui/components/link/embedded-html-links/component.js:16` | MEDIUM (Jev 0.72; arbiter LOW, F9) | Astra MEDIUM | deferred (Jev fix-now 0.35): handlers bound once, later links and middle click do nothing. No security impact. |
| B9 | `src/app/services/auth/service.js` | MEDIUM (Jev 0.90) | Astra MEDIUM | rejected-noise: arbiter DISAGREE 0.8 (F7), Helix rejects foreign-client tokens. Jev real 0.48. |
| C1 | `src/app/init/instance-initializers/nwjs/window.js:161` | MEDIUM (Jev 0.70; arbiter LOW, F1) | ui Opus MEDIUM, Fable LOW | fixed, a5de4cd0: display change while minimized reset the live window. |
| C2 | `src/app/init/instance-initializers/nwjs/window.js:139-149` | LOW | ui Opus+Fable | fixed, 64bc1de6: minimized flag also cleared on focus. |
| C3 | `src/app/ui/routes/-mixins/routes/infinite-scroll/index.js:158,169` | LOW | ui Opus | fixed, 2a088e7c: stale-fetch guard left isFetching set. |
| C4 | `src/app/nwjs/Window/reset.js:16` | LOW | ui Fable | fixed, a324fa28: empty screen list threw. |
| S1 | `src/app/utils/parameters/Substitution.js` | MEDIUM (Jev 1.25) | Astra HIGH | fixed, 236779b0: leading-dash guard checked the replacement, not the finished option name. |
| S2 | `src/app/utils/node/http/HttpServer.js` | MEDIUM (Jev 1.02) | Astra MEDIUM | fixed, 50467249: `::1` bind errors other than missing IPv6 now fail closed. |
| S3 | `src/app/services/streaming/spawn.js` | MEDIUM (Jev 0.86) | Astra MEDIUM | deferred (Jev fix-now 0.32): debug log still shows `env` verbatim and URL query strings. Fixed in Round 10 (`1db1a98f`). |

Counts: 21 fixed, 3 deferred (B4, B8, S3), 1 rejected-noise (B9), 2 won't fix (B7, D4).

Astra's last look at the S1/S2 fixes raised two more cases. Both need an unusual player-args template written by the user; the default templates are not affected. The arbiter rated this class (the user's own template) LOW. Both fixed in Round 10 (`cad9a3ff`):
- S1a `src/app/utils/parameters/Substitution.js`: fixed in Round 10 (`cad9a3ff`), was LOW: an empty value is not tracked, so literal template text around it can form a long option, e.g. `-{game}-version` with an empty game gives `--version`.
- S1b `src/app/utils/parameters/Substitution.js`: fixed in Round 10 (`cad9a3ff`), was LOW: a literal single dash plus a value can form a short option, e.g. `-{title}`. A complete fix would validate templates against an allowlist of options that may hold variables. S1-S3 came from the Astra security look at the fix round.

Not fixed, observed by builders (open, LOW):

- `chat/service.js`: a concurrent caller during setup gets the provider before setup started. Fixed in Round 10 (`fadd75d0`).
- `launch`: any stderr line ends a running stream. Fixed in Round 10 (`ad3635a8`).
- E11 drops interpreter flags: `-sP` is not passed to Python. Fixed in Round 10 (`5d6dc3e4`).
- E6: the cache is cleared only on a settings change or a stream error after a watch failure. Fixed in Round 10 (`977d97fe`).
- Quick quality toggles A->B->A before the child closes end the stream as completed. Fixed in Round 10 (`4712228d`).
- Deploy `getRelease` reads only the first 100 releases. Still deferred (DEPLOY).
- NW.js event order for minimize and restore is unverified on real Windows and Linux. Still open (NWJS_ORDER).

Verified only by lint or static checks (CI or Windows only): the release job, installer de-elevation and the rootless `test.sh` branch. Live Twitch validate and revoke were tested only with mocks. The CORS preflight was verified live (`allow-origin *`).

UI check: none. NW.js desktop app, no browser check possible in this environment.

### Dependency scan (Round 9)

- Tool: `osv-scanner` v2.7.1 (image digest `sha256:a70ffffc2bfd...`) on `yarn.lock`, 2026-12-05.
- Result: new advisories since the last scan, all build or test time only, LOW, open:
  - `glob` 13.0.7, 7.1.6, 7.1.7: GHSA-c6wh-w8c3-cv3g, GHSA-qxr8-q827-836c, fix 14.0.6 (via grunt, rimraf, archiver). Resolved in Round 10.
  - `minimatch` 10.2.6: GHSA-c859-jr93-m5j4, fix 11.0.8 (via eslint). Resolved in Round 10.
  - `terser` 5.46.0: GHSA-6jpm-p5cq-9q44, fix 5.51.3 (webpack minifier). Resolved in Round 10.
  - `ws` 7.5.13: GHSA-37g9-w4hg-h9qr, fix 7.5.14 (via chrome-remote-interface, test runner). Resolved in Round 10.
- The `punycode` direct dependency was removed (4909ea0f). Other reviewed advisories stay filtered by `osv-scanner.toml`.

Astra cost: $0.1732 (build and net hunks) + $0.0982 (stream hunks) + $0.0804 (final look at the fix round) + $0.0374 (last look at S1/S2) = $0.3892 total.

Open items: D4 (build-time deps), the new osv advisories above, B4, B8, S3, S1a, S1b, the builder-observed list, CI-only and Windows-only verification gaps. Round 10 resolved the osv advisories, S3, S1a, S1b and the builder-observed list except Deploy `getRelease` and NW.js event order. Still open: D4, B4, B8, the two exceptions, and the verification gaps.

## Round 10 (2026-12-05): triage and fix of open items

The triage came first: Jev rated each open item for real and fix-now. The triage table is kept below as it was.

Triage table (before any fix). Baseline `53f78bfd`. 1 Sonnet agent mapped the lockfile fix paths. 1 Jev batch (3037 input tokens): real (noul) and fix-now (noul) per item, plus approach choices for S1 and STDERR.

| item | path | Jev real | Jev fix-now | proposed fix |
|------|------|----------|-------------|--------------|
| STDERR | `src/app/services/streaming/launch/index.js:94` | 0.86 | 0.72 | After "Starting player" for the current child, stderr lines that `parseError` does not know are only logged. Jev approach `log_after_start` 1.00. |
| QUALITY | `src/app/data/models/stream/model.js:145`, `launch/index.js:72` | 0.82 | 0.65 | Observer marks the running child (`spawn.relaunch = true`) before kill. `onExit` relaunches marked children. |
| S1a/S1b | `src/app/utils/parameters/Substitution.js:113-122` | 0.79 | 0.65 | Track empty values too. Guard args starting with `-` when a value starts in the option name: before `=` for `--`, at index <= 1 for `-`. Jev approach `position_guard` 0.99. |
| CHAT | `src/app/services/chat/service.js:71-90` | 0.40 | 0.66 | Store both maps in the same tick: `setup = logDebug(...).then(() => inst.setup(...))`. |
| E11 | `src/app/services/streaming/provider/find-pythonscript-interpreter.js:8-9` | 0.56 | 0.57 | Capture shebang flags. Return `ExecObj(exec, [...flags, file])` when no custom exec is set. |
| S3 | `src/app/services/streaming/spawn.js:40-44` | 0.52 | 0.53 | Log env keys only. Redact query strings of http(s) URLs. The only env the app sets is `PYTHONPATH`. |
| E6 | `src/app/services/streaming/cache/item.js:9-15`, `cache.js` | 0.77 | 0.52 | `watch()` reports failure. `Cache.set` does not keep an entry it cannot watch. |
| DEPS | `yarn.lock`, `osv-scanner.toml` | 0.07 | 0.42 | Refresh the lockfile for terser 5.46.0 (`yarn.lock:5384`) and ws 7.5.13 (`yarn.lock:5692`), both fixed within range. Ignore entries for glob 7.1.6/7.1.7/13.0.7 and minimatch 10.2.6 (build time only, glob 14 breaks glob 7 callers). |
| B4 | `src/app/services/notification/polling.js:175-189` | 0.72 | 0.39 | `_pollQuery` reports a partial list. `cacheFill` does not count misses on partial lists. |
| B8 | `src/app/ui/components/link/embedded-html-links/component.js:16-68` | 0.55 | 0.36 | Delegate events on `this.element` with `closest("a")`, including `auxclick` for the middle button. |
| DEPLOY | `build/tasks/common/deploy/github.js:23-25` | 0.43 | 0.31 | Loop over pages until the release is found or a page is short. |
| NWJS_ORDER | - | - | - | Manual check on real Windows and Linux desktops only. |

### Fix round

- Baseline: `53f78bfd`.
- Version: 2.7.1, release commit `43a73936`.
- User scope: fix-now + borderline + DEPS. B4, B8 and DEPLOY stay deferred.
- Process: 2 Opus builders in worktrees (streaming; parameters+chat), 1 Sonnet risk hunter, 4 reviewers (Opus and Fable per unit), 1 Opus arbiter (3 findings), 1 Sonnet fix builder, 3 Astra calls, 2 Jev batches (4874 and 1735 input tokens). Both worktrees started on the stale commit 18188a36. The builders fast-forwarded them to master.
- Machine checks (final, master `43a73936`): `scripts/test.sh` exit 0, `test:coverage` `4339` assertions passed (baseline 4275), `webpack:i18n` + `webpack:prod` pass, `scripts/check-version.sh` 2.7.1 OK.
- Proofs: every new test failed with its fix reverted. Main re-ran the A1 "Kill" test (1/4337 failed with the fix reverted) and the R1 test (`1/4339 failed with the fix reverted, 4170 ms`).

Planned items:

| item | outcome |
|------|---------|
| STDERR | fixed, `ad3635a8` |
| QUALITY | fixed, `4712228d` |
| S1a/S1b | fixed, `cad9a3ff` |
| CHAT | fixed, `fadd75d0` |
| E11 | fixed, `5d6dc3e4` |
| S3 | fixed, `1db1a98f` (spawn log: env keys only, URL query redacted) and `32f9b517` (custom params left out of the provider resolve log) |
| E6 | fixed, `977d97fe` |
| DEPS | fixed, `16370c60` (terser 5.51.4, ws 7.5.14, within range) and `e9d36aa9` (osv ignores for glob GHSA-c6wh-w8c3-cv3g, GHSA-qxr8-q827-836c and minimatch GHSA-c859-jr93-m5j4, build and lint only, until 2027-05-31) |
| B4, B8, DEPLOY | deferred: user scope, Jev fix-now below 0.40 |
| NWJS_ORDER | open: manual check on real desktops |

Review findings (sev = final; Jev numbers in brackets):

| id | path:line | final sev | raised by | outcome |
|----|-----------|-----------|-----------|---------|
| R10-A1 | `src/app/data/models/stream/model.js` kill() | LOW (Jev 0.31, fix 0.88) | Fable MEDIUM 0.8, Opus LOW; arbiter ADJUST LOW 0.8 | fixed, `7a6d2088`: pre-existing window. A user stop during a pending quality relaunch no longer relaunches. |
| R10-A2 | `src/app/services/streaming/launch/index.js` onStdErr | MEDIUM (Jev 1.04, fix 0.87, redact over drop 1.00) | Fable LOW, Opus LOW | fixed, `6766e363`: player stderr lines in the debug log go through `redact()`. |
| R10-A3 | `src/app/services/streaming/launch/index.js` | LOW | Fable 0.4 | deferred (Jev real 0.55, fix 0.28): after the player start, unknown stderr lines are hidden from the in-app stream log. |
| R10-A4 | `src/app/services/streaming/provider/find-pythonscript-interpreter.js` | LOW | Fable 0.4 | rejected-noise (Jev real 0.21, fix 0.20): flags on a fallback interpreter. Opus found it practically unreachable. |
| R10-A5 | `src/app/services/streaming/player/resolve.js:44,70` | LOW (Jev 0.57) | Opus | fixed, `f327fc36`: custom player args left out of the resolve logs. |
| R10-AS1 | `src/app/services/streaming/spawn.js` redact | LOW (Jev 0.65, fix 0.63) | Astra MEDIUM; arbiter DISAGREE LOW 0.75 | fixed, `015f77ca`: pre-existing. `secret`, `query-param` and `api-?key` added. |
| R10-AS2 | shebang `-m`/`-c` flags | LOW | Astra | rejected-noise (Jev real 0.27, fix 0.11): the script runs anyway. |
| R10-B1 | `src/app/utils/parameters/Substitution.js` | LOW | Fable 0.5 | deferred (Jev real 0.66, fix 0.27): an empty value after a short option (`-T{title}`) leaves a bare `-T`. Pre-existing, no injection. |
| R10-B2 | Substitution tests | LOW | Fable | deferred (Jev real 0.13, fix 0.52): no test for two placeholders in one arg. The code is correct. |
| R10-B3 | Substitution single-dash guard | LOW (Jev 0.39, fix 0.34) | Opus LOW, Astra MEDIUM; arbiter DISAGREE LOW 0.8 | won't fix: `-v{status}` can extend a flag cluster. This is the deliberate position-guard trade-off that keeps `-T{title}` working. The allowlist was rejected. |
| R10-B4 | Substitution both guards | LOW (Jev 0.44, fix 0.68) | Opus | fixed, `b01eaf0f`: on win32 only, a leading `/` counts as an option prefix (MPC-HC and PotPlayer `/switch`). |
| R10-R1 | `src/app/services/streaming/spawn.js` `reSecretValue` | MEDIUM (Jev 0.82, fix 0.90) | Astra final look | fixed, `a6cda070`: super-linear backtracking (measured 327 ms on a 2000-char line, minutes at 20000). Match starts limited with `(?<=^|=)`, same matches. |
| R10-R2 | `src/app/services/streaming/launch/index.js` player stderr | LOW (Jev 0.31, fix 0.57) | Astra MEDIUM | deferred: header-style secrets (`Authorization: Bearer x`) inside a player stderr line are not masked. Needs user-set headers plus verbose output. |
| R10-R3 | Substitution single-dash guard | LOW (Jev 0.5, fix 0.31) | Astra MEDIUM | deferred, B3 class: `-shut{title}` on players that accept single-dash long switches. |

Counts: 6 fixed (A1, A2, A5, AS1, B4, R1), 5 deferred (A3, B1, B2, R2, R3), 2 rejected-noise (A4, AS2), 1 won't fix (B3). Total 14. Planned items: 8 fixed, 3 deferred (B4, B8, DEPLOY), 1 open (NWJS_ORDER).

Observations, not triaged (open, LOW):

- An empty standalone `{var}` token is dropped, so a preceding `--opt` takes the next argument.
- mpv expands `${...}` in values when a user template lacks the `$>` prefix.
- `chat/service.js:76-82` logs chat provider user data.

#### Dependency scan (Round 10)

- Tool: `osv-scanner` v2.7.1 (image digest `sha256:a70ffffc2bfd...`) on `yarn.lock` after the DEPS commits, 2026-12-05.
- Result: no issues found, 15 filtered by `osv-scanner.toml`.

Astra cost: $0.0556 (S1) + $0.0802 (S3/E11) + $0.0615 (final look) = $0.1973.

UI check: none. NW.js desktop app, no browser check possible in this environment.

Open items: B4, B8, DEPLOY, R10-A3, R10-B1, R10-B2, R10-R2, R10-R3, the observations above, NWJS_ORDER, and the CI-only and Windows-only verification gaps from Round 9.

## Round 11 (2026-12-05): release 2.7.1

- Baseline: `5bafad6a`. Fix commit: `7ffe04fb`. Tag `v2.7.1` on `7ffe04fb`. No version bump: 2.7.1 was never tagged or released, and only a test changed after the release commit `43a73936` (Jev no-bump 0.69).
- Process: main only, 1 Jev call (807 input tokens), 0 Astra calls, 2 Docker runs.
- Machine checks (`7ffe04fb`): `scripts/test.sh` lint, `test:coverage` 4339 assertions passed, `webpack:i18n` + `webpack:prod` pass, `scripts/check-version.sh` 2.7.1 OK. Proof: with `isWin: true` injected, exactly the fixed assertion fails (1/4339). This is the same failure as Windows CI.
- CI: master run 47576800403 green on ubuntu-latest and windows-latest. The tag was pushed after that run (Jev: push the tag after master CI, 0.86). Tag run 47577064086: both tests and the release job passed.
- Release: https://github.com/maxysoft/streamlink-twitch-gui/releases/tag/v2.7.1 (not a draft). Assets: linux64 tar.gz, x86_64 AppImage, macOS tar.gz, win32/win64 installers and zips, checksums.

| id | path:line | final sev | raised by | outcome |
|----|-----------|-----------|-----------|---------|
| R11-CI | `src/test/tests/utils/parameters/Substitution.js` "Keeps paths on other platforms" | LOW | windows-latest CI on `5bafad6a` | fixed, `7ffe04fb`: the assertion used the real platform module, so on Windows `/tmp/...` was guarded as a `/switch`. It now injects `isWin: false`. Shipped code is unchanged. |

Open items: unchanged from Round 10. Also, `v2.7.0` was never tagged, so the CHANGELOG compare link `v2.7.0...v2.7.1` points at a missing tag.

## Round 12 (2026-12-06): Windows window never shows

- Baseline: `8763756f`. Fix commit: `c5276e73`. Release commit: `381e49b8` (2.7.2). Not tagged or pushed.
- Process: main only, 0 subagents, 0 Jev calls (one viable fix, confirmed by the user on real Windows), 0 Astra calls, 1 Docker run.
- Report: on Windows 2.7.1 starts 6 NW.js processes but no window. With `--loglevel debug` no log dir `%TEMP%\streamlink-twitch-gui\logs` is created, so the app bundle never ran.
- Cause: the release manifest ran NW.js 0.121.0 in legacy NW1 mode (`--disable-features=nw2`), kept from upstream's 0.83.0 pin. The test manifest `src/test/package.json` does not set that switch, so CI only ever ran NW2 mode and never ran the release configuration.
- Proof: the user removed `--disable-features=nw2` from the installed `package.json` on Windows. The window shows, the tray icon restores it, and starting a stream hides the window to the tray and reopens it.
- Machine checks (`381e49b8`): `scripts/test.sh` lint, `test:coverage` 4339 assertions passed, `webpack:i18n` + `webpack:prod` pass, built `build/tmp/prod/package.json` has no `nw2` switch, `scripts/check-version.sh` 2.7.2 OK.

| id | path:line | final sev | raised by | outcome |
|----|-----------|-----------|-----------|---------|
| R12-NW1 | `src/app/package.json:26` | HIGH | user, Windows 2.7.1 | fixed, `c5276e73`: dropped `--disable-features=nw2`, so NW.js runs in its default NW2 mode. |

Open items: unchanged from Round 11. Also not checked: NW2 mode on Linux and macOS desktops, and the minimize/restore event order (NWJS_ORDER). CI still does not start the release manifest.

## Round 13 (2026-12-06): release size vs upstream

- Baseline: `e13522c4` (2.7.2). Compared against upstream `v2.5.3` release assets. No code change.
- Process: main only, 0 subagents, 0 Jev calls, 0 Astra calls, 0 Docker runs. Zip contents read through HTTP range requests on the central directory; the linux64 and macOS tar.gz files were streamed through `tar tzv`.
- Release sizes, upstream v2.5.3 vs fork v2.7.1: win64 installer 90 vs 152 MB, win64 zip 130 vs 214 MB, linux64 tar.gz 151 vs 195 MB, macOS tar.gz 130 vs 193 MB, x86_64 AppImage 147 vs 175 MB.
- Cause: the NW.js runtime, 0.83.0 (Chromium 120) to 0.121.0 (Chromium 158). The app bundle is the same size as upstream within 10 KB (vendor.js 697 vs 700 KB, main.js 219 vs 223 KB, translation.js 362 vs 359 KB). Unpacked win64 grew 368 to 563 MB: nw.dll +118.5 MB, `locales/` +31.8 MB, new dxcompiler.dll +24.3 MB and dxil.dll +1.4 MB, resources.pak +19.8 MB, node.dll +12.9 MB; libGLESv2.dll -7.3 MB, credits.html -8.9 MB. linux64 unpacked is 526 MB (libnw.so 304 MB, libnode.so 46 MB).
- Dead code check: the graph `dead_code` mode lists 279 symbols, all Ember resolver hooks (adapter/serializer methods, services) and so false positives. No fork-added bloat in the shipped bundle.

| id | path:line | final sev | raised by | outcome |
|----|-----------|-----------|-----------|---------|
| R13-PAKINFO | `build/tasks/configs/compile.js` (win32, win64, linux64 `after`) | LOW | main | fixed in Round 14: NW.js ships `locales/*.pak.info`, Chromium grit metadata the runtime never reads. 228 files, 73.3 MB on win64 and 71.6 MB on linux64, about 8 MB of each download. Upstream 2.5.3 shipped 57 of them (55.7 MB). macOS has none. Fix: a `clean` target run after compile. |
| R13-DXC | `build/tasks/configs/compile.js` (win32, win64) | LOW | main | fixed in Round 14 (user approved, Windows start test pending): dxcompiler.dll + dxil.dll (25.7 MB, about 10 MB of the download) serve only WebGPU on D3D12, which the app does not use. Removal is untested on Windows. |
| R13-LOCALES | `build/tasks/configs/compile.js` | LOW | main | won't fix (user decision, Round 14): Chromium locale paks are 52 MB (about 13 MB of the download). Keeping only en-US plus the app's languages makes Chromium's own strings fall back to English for other system locales. |
| R13-DEVDEPS | `build/tasks/webpack/configurators/ember/decorators.js`, `package.json` | LOW | main | fixed in Round 14, except `js-yaml`, which stays (see R14-JSYAML): build-time only, not shipped. No source imports `@ember-decorators/*`, so the decorators configurator and the `ember-decorators` and `@ember-decorators/argument` devDependencies are dead (upstream leftover). `loader-utils` has no user (upstream leftover). `js-yaml` (added in `9bda35c8`) has no direct user. |

Open items: Round 12 items, plus R13-PAKINFO, R13-DXC, R13-LOCALES, R13-DEVDEPS.

## Round 14 (2026-12-06): release trim, 2.7.3

- Baseline: `3a6dc6d1` (2.7.2). Commits: d589fded, 56d5bf89, ae14f1ce, 6431d9ab. Version 2.7.3.
- Process: main edits, 1 Fable 5.2 reviewer, 1 Jev call (845 input tokens), 1 Astra call ($0.027, installer severity only, Jev confidence 0.28), 4 Docker runs. User decisions: remove the DXC DLLs, keep all locale paks, remove the dead devDependencies.
- Change: new `clean:trim_win32`, `clean:trim_win64`, `clean:trim_linux64` targets run first in each `compile` `after` list. They delete `locales/*.pak.info` and, on Windows, `dxcompiler.dll` + `dxil.dll`. Unpacked release size, measured in Docker from the cached NW.js 0.121.0 runtimes: win64 560 to 460 MB, win32 490 to 405 MB, linux64 525 to 456 MB. All 228 `.pak` files and the other 9 DLLs stay. macOS unchanged.
- Verification: lint, 4339 assertions, i18n and prod build pass after `yarn remove`. `grunt compile:linux64` ran end to end with the trim. `compile:win64`/`win32` stop at `spawn wine ENOENT` (nw-builder's rcedit step; CI installs wine), so `clean:trim_win32` and `clean:trim_win64` ran directly on the extracted trees (230 paths each). The rendered win64 `installer.nsi` holds the three upgrade `Delete` lines and no trimmed file in its uninstaller list. The full suite did not rerun after the last change (installer template, version, CHANGELOG), which no test covers.
- Jev: DLL removal safe 0.93; ship the installer fix now 0.71; installer severity cosmetic 0.52 / moderate 0.48 (confidence 0.28). Astra: MEDIUM, fix now (0.96). Recorded as MEDIUM.

| id | path:line | final sev | raised by | outcome |
|----|-----------|-----------|-----------|---------|
| R14-NSIS | `build/resources/installer/installer.nsi:89` | MEDIUM | Fable | fixed: `File /r` only overwrites, so an upgrade from 2.7.2 or older kept the old DLLs and 228 `locales\*.pak.info` (about 98 MB). The uninstaller list is built from the trimmed tree, so uninstall left them and `$INSTDIR` behind. The installer now deletes those files before `File /r`. Not built locally (no makensis). |
| R14-VERSION | `package.json:3` | LOW | Fable | fixed: 2.7.3 with CHANGELOG entry. |
| R14-JSYAML | `package.json` (`js-yaml`) | n/a | main | rejected-noise (R13-DEVDEPS part): `9bda35c8` added `js-yaml` 4 as a root devDependency on purpose. `js-yaml-js-types` requires it without declaring it, and without the hoisted copy the Gruntfile fails to load. |

#### Dependency scan (Round 14)

- Tool: `osv-scanner` v2.7.1 (image digest `sha256:a70ffffc2bfd...`) on `yarn.lock` after removing ember-decorators, @ember-decorators/argument and loader-utils, 2026-12-06.
- Result: no issues found, 15 filtered by `osv-scanner.toml`.

Open items: Round 12 items. Windows start test of 2.7.3 (GPU process starts, `chrome://gpu` shows no new errors without the DXC DLLs). Upgrade-over-2.7.2 install and uninstall on Windows.

## Round 15 (2026-12-06): flaky Windows CI test

- Baseline: `53ca2837`. CI run 47595814283 failed on windows-latest only: 1/4339, `services/auth` "Sign in - success" assertion "Opens browser with correct OAuth URL when signing in". Ubuntu passed; the same test passed on `e13522c4` and `7ffe04fb`.
- Process: main only, 0 subagents, 0 Jev calls, 0 Astra calls, 5 Docker runs.
- Cause: the fake HTTP server emits `listening` from `process.nextTick`, and the test waited with a page `setTimeout(0)`. In NW.js the page timers and Node's tick queue drain independently, so a slow runner can fire the timer before the browser opens. Test-only race from `ab7141f6`, not related to 2.7.3.

| id | path:line | final sev | raised by | outcome |
|----|-----------|-----------|-----------|---------|
| R15-AUTHTICK | `src/test/tests/services/auth.js` (two sign-in tests) | LOW | CI | fixed: the tests await `AuthService.server.listening`. The service registers its browser-open reaction on that promise first, so it always runs before the test resumes. Proof: delaying the open by two microtasks fails exactly these two assertions (2/4339). Full suite 4339/4339. No version bump (test only). |

Open items: as in Round 14.

## Round 16 (2026-12-06): Tauri migration plan

- Baseline: `7bea74ba`. Planning only, no code change, no version bump. Result: `TAURI_PLAN.md`.
- Process: 2 Sonnet subagents (codebase inventory, web research on Tauri/CEF/framework versions), 1 Jev batch (9 questions), 1 Astra call ($0.058) for the three answers with confidence below 0.5, 1 user question round, 0 Docker runs.
- Jev: Svelte 5 + SvelteKit 0.81, Rust commands 1.0, store plugin 1.0, notification plugin 1.0, oauth plugin 0.80, plain CSS 0.95, npm 0.54, e2e 0.56, strategy shell-first 0.66 (confidence 0.49).
- Astra: single rewrite 0.90, npm 0.74, e2e smoke suite 0.85. Jev and Astra disagreed on strategy, so the user decided: one rewrite.
- User decisions: OS webviews on Tauri 2 (Chromium on Linux and macOS only via the Tauri 3 alpha CEF runtime), one rewrite shipped as 3.0.0, automatic NW.js localStorage import, drop Growl and 32-bit Windows, add the auto-updater.

Open items: as in Round 14.

## Round 17 (2026-12-06): Tauri migration, phase 0

- Scope: phase 0 of `TAURI_PLAN.md` on branch `tauri`. Baseline: `e1a7dbf1`. Version 3.0.0-alpha.0.
- Commits: `b68ae686` (NW.js app moved to `legacy/`), `8b26796c` (Tauri 2 + SvelteKit 3 scaffold, Docker image `scripts/tauri.Dockerfile`, `scripts/tauri.sh`, CI `.github/workflows/tauri.yml`), `57e487ec` (docs), `580e0442` (spike page), `7eb61df7` (page fixes), `ca36f81d` (Rust spike commands), `91ee732b` (own login listener), `166d129b` (login page and handler fixes), `d188bdc3` (scan exceptions), `4cf206fb` (plan results). Merges: `b2772004`, `fc34e937`.
- Process: 2 Opus builders (Rust, frontend) in worktrees, 1 Sonnet risk hunt. Reviews by Fable: 2 readers per unit for frontend and Rust, 1 for the login fix. 2 Fable arbiters, 1 Fable fixer. Jev 5 calls (r1 decisions, r2-r5 triage). Astra 3 calls: r1 decisions $0.036, Rust security pass $0.157, login-fix final look $0.102, total $0.295.
- Decisions (r1): two builders (Jev 0.97), TypeScript 6.0.3 (0.97), version 3.0.0-alpha.0 (0.90), spike CI workflow (0.83). Two Jev answers had low confidence and went to Astra: updater deferred (Jev 0.68, Astra 0.80), NW.js CI jobs dropped from the branch (Jev 0.62, Astra 0.97).
- Phase 0 check results: see `TAURI_PLAN.md`, "Phase 0 results". CORS passed on the server side. TypeScript 7 failed, so 6.0.3 is used. The oauth plugin failed review, so the app has its own listener. The desktop checks are pending.
- Verification: `scripts/tauri.sh` is green on a tree equivalent to `4cf206fb` (svelte-check 0 errors and 0 warnings, fmt, clippy `-D warnings`, 13 cargo tests). `tauri build --debug --no-bundle` passes. Xvfb run of the integrated app: the page renders, all event listeners register, 0 panic lines. Windows-only code was never compiled. No desktop checks have run yet.

Ids in this round carry the prefix `R17-`, because earlier rounds already use `A1`, `P1` and similar ids.

Frontend unit (spike page):

| id | path:line | final sev | raised by | outcome |
|----|-----------|-----------|-----------|---------|
| R17-F1 | `src/lib/spike/Login.svelte:29` | MEDIUM | both Fable readers | fixed, `7eb61df7`: `cancel_login` was missing on the error paths. |
| R17-F2 | `src/lib/spike/Launch.svelte:10` | MEDIUM | both Fable readers | fixed, `7eb61df7`: the id counter was reset on reload. |
| R17-F3 | `src/lib/spike/Login.svelte:44` | LOW (arbiter) | both Fable readers | fixed, `91ee732b`: a wrong state cancelled the login. Rust now accepts only the expected state. |
| R17-F4 | `src/lib/spike/Notification.svelte:10` | n/a | both Fable readers | rejected-noise: the claim was that `onAction` is mobile-only. Plugin 2.8.1 `desktop.rs:103-112` reports desktop clicks as `tap`. |
| R17-F5 | `src/lib/spike/LegacyImport.svelte:33` | MEDIUM (arbiter) | both Fable readers | fixed, `7eb61df7`: imported values were rendered with only `access_token` masked. The page now shows only origin, key, length and top-level keys. |
| R17-F6 | `src/lib/spike/Login.svelte:24` | LOW | both Fable readers | fixed, `7eb61df7`: a double click overwrote the state. |
| R17-F7 | `src/lib/spike/Launch.svelte:37` | LOW | Fable reader 1 | deferred to phase 1: only the last id can be killed. |
| R17-F8 | `src/lib/spike/commands.ts:20` | n/a | Fable reader 1 | rejected-noise (Jev real 0.14): curried `listen` wrapper. |
| R17-F9 | `src-tauri/src/lib.rs` | MEDIUM for the product (arbiter; Astra HIGH) | Fable reader 2, Astra | deferred, phase 1 must-do: `launch_stream` takes any exec from the webview. |

Rust unit (spike commands):

| id | path:line | final sev | raised by | outcome |
|----|-----------|-----------|-----------|---------|
| R17-L1 | `src-tauri/src/login.rs:26` | MEDIUM | both Fable readers, Astra | fixed, `91ee732b`: the `tauri-plugin-oauth` listener was one-shot, and any web page could stop it (`/exit`, forged `/cb`). The app now has its own loopback listener. |
| R17-L2 | `src-tauri/src/login.rs:26` | MEDIUM | both Fable readers, Astra | fixed, `91ee732b`: the plugin listener had no read timeout, and one stalled connection blocked its single thread. |
| R17-R5 | `src-tauri/src/stream.rs:167` | LOW (arbiter) | both Fable readers | deferred: no line length cap. |
| R17-R6 | `src-tauri/src/stream.rs:121` | LOW | Fable reader 1 | deferred: the id is removed before `stream:exit`. |
| R17-R7 | `src-tauri/src/stream.rs:187` | LOW | Fable reader 1 | deferred: bare `taskkill` in a tokio task. |
| R17-R10 | `src-tauri/src/lib.rs:76` | LOW | Fable reader 1 | deferred: blocking import in an async command. |
| R17-R11 | `src-tauri/src/lib.rs:167` | LOW | Fable reader 1 | deferred: on Linux the tray is created without a tray host. Same behaviour as the NW.js app. |
| R17-R12 | `src-tauri/src/stream.rs:128` | LOW | Fable reader 2 | deferred: 500 ms output grace. |
| R17-R13 | `src-tauri/src/stream.rs:206` | LOW | Fable reader 2 | deferred: the tests do not compile on Windows. |
| R17-A1 | `src-tauri/capabilities/default.json` | n/a | Astra | rejected-noise (arbiter 0.85): separate webview for Twitch content. |
| R17-A2 | `src-tauri/src/login.rs:22` | n/a | Astra | rejected: the claim was that a port takeover leaks the token. The page opens the browser only after `start_login` succeeds (`Login.svelte:29`). |
| R17-A3 | `src-tauri/src/legacy.rs:40` | LOW | Astra | deferred: the temporary LevelDB copy survives a crash. |
| R17-A4 | `src-tauri/src/legacy.rs:73` | LOW | Astra | deferred: auth is read from any origin. |
| R17-A5 | `src-tauri/src/stream.rs:86` | n/a | Astra | rejected-noise: heuristic redaction. |
| R17-A7 | `src-tauri/src/stream.rs:152` | LOW | Astra | deferred: `kill_all` sends SIGTERM only. |

Login fix (`91ee732b`):

| id | path:line | final sev | raised by | outcome |
|----|-----------|-----------|-----------|---------|
| R17-P1 | `src-tauri/src/oauth-redirect.html:40` | MEDIUM | Fable, Astra | fixed, `166d129b`: a denial reloaded into the stopped listener, and the token stayed in the address bar until the XHR ended. |
| R17-P2 | `src-tauri/src/oauth-redirect.html:39` | LOW | Fable | fixed, `166d129b`: a denial was shown as success. Jev did not settle the severity (0.38 / 0.45). It was not escalated: the fix-now answer was clear (0.71) and the label changes nothing. |
| R17-P3 | `src-tauri/src/login.rs:158` | LOW | Fable | fixed, `166d129b`: the handler ran after its task was aborted. |
| R17-P4 | `src-tauri/src/login.rs:90` | n/a | Fable, Astra | rejected: a restart within milliseconds of a cancel might find the port still bound. It did not reproduce on Linux (the break-proof passed with the retry disabled), so the retry was reverted (Jev keep 0.21). |
| R17-AR1 | `src-tauri/src/oauth-redirect.html:36` | n/a | Astra | deferred (Jev real 0.38): the token is in the `/token` URL. |
| R17-AR4 | `src-tauri/src/login.rs:124` | n/a | Astra | deferred: accept-and-drop at 32 connections. |
| R17-AR5 | `src-tauri/src/login.rs:174` | n/a | Astra | rejected-noise: no Host check. |
| R17-AR6 | `src-tauri/src/oauth-redirect.html:13` | n/a | Astra | rejected-noise: the noscript copy-token text is kept from the NW.js app. |

#### Supply chain gaps (Round 17)

Reported, not fixed:

- The apt packages in `scripts/tauri.Dockerfile` are not version-pinned. The base image is pinned by digest.
- `rusty-leveldb` pulls the unmaintained `fs2`.
- The Windows NSIS and AppImage bundlers download tools at build time without pins (phase 4).

#### Dependency scan (Round 17)

- Tool: `osv-scanner` (image digest `sha256:a70ffffc2bfd33482953e5d6b64c6fcdb30239717a07b0f0d3ab2859ce3e4cde`) on `package-lock.json` and `src-tauri/Cargo.lock`, 2026-12-06.
- Result: no vulnerabilities. 4 unmaintained-crate notices are accepted in `osv-scanner.toml` until 2027-03-31: RUSTSEC-2026-0543 (`chrono` 0.4.45, via `tauri-utils` > `serde_with`) and RUSTSEC-2026-0370, RUSTSEC-2026-0371, RUSTSEC-2026-0372 (`zvariant`, `zbus_names`, `zvariant_derive`, via `zbus` 5.19 from `tauri-plugin-notification` and `tauri-plugin-opener`).
- The yarn-era exceptions were removed from the branch's `osv-scanner.toml`. Master keeps its own file.

UI check: Xvfb run only (see Verification). No run on a real desktop.

Open items: for the NW.js app on master, as in Round 14. For branch `tauri`:

- Phase 0 desktop checks on Windows 11, macOS, and Linux with X11, Wayland and NVIDIA. The spike CI workflow builds the Windows and macOS artifacts on manual dispatch.
- The updater check needs a test repo.
- Confirm the Tauri identifier `io.github.maxysoft.streamlink-twitch-gui` before the first beta.
- Token storage is undecided: store file or keyring.
- Phase 1 carry-overs (deferred findings): R17-F9 (must-do), R17-F7, R17-R5, R17-R6, R17-R7, R17-R10, R17-R11, R17-R12, R17-R13, R17-A3, R17-A4, R17-A7, R17-AR1, R17-AR4.
- The three supply chain gaps above.

## Round 18 (2026-12-06): Tauri migration, phase 1

- Scope: phase 1 of `TAURI_PLAN.md` on branch `tauri` (app shell and launch backend). Baseline: `e6286d7c`. Version 3.0.0-alpha.1.
- Commits: merges `974718bb` (shell) and `97c2839d` (launch; it also wired `Launch::shutdown` into the exit hook and the legacy launch import), `abe81132` (`rust-version = "1.94"`, the minimum of `tauri-plugin-dialog`), `7d6ff075` (launch review fixes), shell fixes `89ca4e10`, `a5a01c10`, `641f75bd`, `3da53c1c`, `5a405883`, `387fe15d`, `7d3f82e6`, `974a447f`. Docs `bc27ea58`, release `974d8605`.
- Process: spec, then a Sonnet risk hunt (11 risks, all forwarded to the builders and covered), 2 Opus builders in worktrees (shell, launch), and 2 readers (Opus + Fable) per unit: shell, and launch split into launch-args and launch-proc.
- Astra security pass per unit. Main verified the single-reviewer MEDIUMs in code and crate sources instead of an arbiter round. 2 Jev batches, 1 Astra severity call for 2 low-confidence severities, fresh Opus fixers, merge, final verify in Docker.
- Verification: svelte-check 0 errors and 0 warnings, fmt, clippy `-D warnings`, 96 Rust tests. Windows and macOS code was never compiled.

Ids in this round carry the prefix `S` (shell) and `L` (launch). Final severity is the Jev score rounded to the nearest level. Two Jev severities had low confidence (0.45 and 0.24) and were replaced by Astra's answer (`update()` HIGH, import MEDIUM).

Shell unit:

| id | path:line | final sev | raised by | outcome |
|----|-----------|-----------|-----------|---------|
| S1 | `src-tauri/src/lib.rs:158` | MEDIUM (Fable; Opus LOW) | both readers | fixed, `97c2839d`: the exit hook did not block until the streams stopped. |
| S2 | `src-tauri/src/cli.rs:6` | MEDIUM | both readers | fixed, `89ca4e10`: the hand-kept `FLAGS` list could silently drop a new argument. |
| S3 | `src-tauri/src/cli.rs:27` | MEDIUM | Fable | fixed, `89ca4e10`: clap stopped at the first bad argument. Confirmed: later arguments were lost. |
| S4 | `src-tauri/src/login.rs:108` | LOW | both readers | fixed, `a5a01c10`: `accepts()`/`end()` race after cancel and restart. |
| S5 | `src-tauri/src/lib.rs:157` | MEDIUM | Opus | fixed, `641f75bd`: no SIGTERM/SIGINT/SIGHUP handling. |
| S6 | `src-tauri/src/lib.rs:157` | MEDIUM | Opus | fixed, `641f75bd`: macOS `RunEvent::Reopen` was not handled. |
| S7 | `src-tauri/src/window.rs:47` | MEDIUM | Opus | fixed, `3da53c1c`: the tray panicked without appindicator. |
| S8 | `src-tauri/src/window.rs:115` | MEDIUM | Opus | fixed, `3da53c1c`: minimize to tray was dropped. |
| S9 | `src-tauri/capabilities/default.json:13` | LOW | Fable | fixed, `5a405883`: `core:webview:default` was unused. |
| S10 | `src-tauri/src/secrets.rs:72` | LOW | Opus | fixed, `387fe15d`: the keyring test passed for any failure. |
| S11 | `src-tauri/src/icons.rs:36,82,92` | MEDIUM | Fable, Astra | fixed, `7d3f82e6`: a client per call, no concurrency cap, and query/fragment variants could fill the disk. |
| S12 | `src-tauri/src/lib.rs:90` | MEDIUM | Opus | deferred to phase 2: a second launch acts on `--launch`/`--goto` without the 2.x settings gate. Recorded as a phase 2 constraint in `TAURI_PLAN.md`. |
| S13 | `src-tauri/src/secrets.rs:30`, `src-tauri/src/login.rs:126` | none (Jev 0.26) | Astra (HIGH) | rejected-noise: by design the page calls Helix with the token (Jev real 0.07). |
| S14 | `src-tauri/capabilities/default.json:34` | LOW (Jev 0.67; Astra MEDIUM) | Astra | rejected-noise: the page can overwrite or delete the keyring token, which is the same trust level as the default settings-file mode (Jev real 0.15). |
| S15 | `src-tauri/src/legacy.rs` | LOW | phase 0 carry-over (R17-A3) | fixed, `974a447f`, before review: the temporary copy of the legacy profile is owner-only. |

Launch unit (launch-args and launch-proc). All fixed in `7d6ff075`, plus `abe81132` for the `rust-version = "1.94"` bump that `tauri-plugin-dialog` needs:

| id | path:line | final sev | raised by | outcome |
|----|-----------|-----------|-----------|---------|
| L1 | `src-tauri/src/launch/mod.rs:113` | MEDIUM | both readers | fixed: a kill during the version check ran before the id was reserved. |
| L2 | `src-tauri/src/stream.rs:266` | MEDIUM | both readers (Opus LOW, Fable MEDIUM) | fixed: the group SIGKILL was skipped once the leader had exited. |
| L3 | `src-tauri/src/launch/resolve.rs:381` | MEDIUM | Fable | fixed: a console window flashed on `--version` on Windows. |
| L4 | `src-tauri/src/launch/mod.rs:112` | LOW | both readers | fixed: no provider cache, so every launch ran `--version` again. |
| L5 | `src-tauri/src/stream.rs:340` | MEDIUM | both readers | fixed: the flood cap was bypassed by error lines. |
| L6 | `src-tauri/src/launch/resolve.rs:129` | HIGH | Fable, Opus (shebang variant, `:270`) | fixed: the executable lookup could resolve against the working directory or an empty `PATH`. |
| L7 | `src-tauri/src/launch/resolve.rs:391` | LOW | Fable | fixed: `--version` output was uncapped. |
| L8 | `src-tauri/src/launch/settings.rs:502` | HIGH | both readers | fixed: dialog escaping missed U+2028, zero-width characters and NBSP. |
| L9 | `src-tauri/src/launch/settings.rs:617` | MEDIUM | both readers | fixed: dialog click fatigue, because dialogs queued without a bound. |
| L10 | `src-tauri/src/launch/settings.rs:596` | HIGH (Astra; Jev confidence 0.45) | both readers | fixed: `update()` overwrote `launch.json` after a read error. |
| L11 | `src-tauri/src/launch/settings.rs:633` | MEDIUM (Astra; Jev confidence 0.24) | Fable | fixed: the import was skipped silently once `launch.json` existed. |
| L12 | `src-tauri/src/launch/settings.rs:126` | MEDIUM | Fable | fixed: a partial `launch_settings_set` reset fields (no `deny_unknown_fields`). |
| L13 | `src-tauri/src/launch/command.rs:116` | none (Jev 0.46) | Fable | fixed: dead `retry_open` check removed. |
| L14 | `src-tauri/src/launch/command.rs:236` | HIGH | both readers, Astra | partly fixed: the confirm dialog now warns about the token for Chatty executables. The token still goes on the command line, as in 2.x. Dropping Chatty login is an open product decision (Jev fix 0.40). |
| L15 | `src-tauri/src/launch/mod.rs:129,181` | MEDIUM | Fable | deferred: no rate limit on `launch_chat` and `launch_setup_check`. |
| L16 | `src/lib/spike/Launch.svelte:41` | LOW | Opus | deferred (Jev fix 0.13): `stream:exit` can arrive before `launch_stream` resolves. The spike page is replaced in phase 2. |
| L17 | `src-tauri/src/lib.rs:162` | LOW | Fable | deferred: an app crash or SIGKILL on Unix leaves stream groups running (no `PR_SET_PDEATHSIG`). |
| L18 | `src-tauri/src/launch/command.rs:147` | none (Jev 0.34) | Astra (HIGH) | rejected-noise: the chat token is supplied by the page by design (Jev real 0.10). |

Phase 0 carry-overs closed in this round (from "Carried over to phase 1" in `TAURI_PLAN.md`):

| id | path:line | final sev | raised by | outcome |
|----|-----------|-----------|-----------|---------|
| R17-F9 | `src-tauri/src/lib.rs` | MEDIUM | phase 0 | fixed: `launch_stream` no longer takes any executable from the page. |
| R17-F7 | `src/lib/spike/Launch.svelte:37` | LOW | phase 0 | fixed: the page can kill any stream, not only the last id. |
| R17-R5 | `src-tauri/src/stream.rs:167` | LOW | phase 0 | fixed: line cap and lone `\r`. |
| R17-A3 | `src-tauri/src/legacy.rs:40` | LOW | phase 0 | fixed: owner-only temp copy (S15). |
| R17-A7 | `src-tauri/src/stream.rs:152` | LOW | phase 0 | fixed: process group, SIGTERM then SIGKILL at exit. |
| R17-R7 | `src-tauri/src/stream.rs:187` | LOW | phase 0 | fixed: `taskkill` by full path and not on a tokio worker. |
| R17-R13 | `src-tauri/src/stream.rs:206` | LOW | phase 0 | fixed: tests compile without `libc` outside `cfg(unix)`. Not compiled on Windows yet. |
| R17-R10 | `src-tauri/src/lib.rs:76` | LOW | phase 0 | fixed: `spawn_blocking` for the import. |
| R17-R6 | `src-tauri/src/stream.rs:121` | LOW | phase 0 | fixed: `stream:exit` is emitted before the id is removed. |
| R17-R12 | `src-tauri/src/stream.rs:128` | LOW | phase 0 | fixed: 1 s output wait. |
| R17-AR1 | `src-tauri/src/oauth-redirect.html:36` | n/a | phase 0 | fixed: the login token travels in a POST body. |
| R17-AR4 | `src-tauri/src/login.rs:124` | n/a | phase 0 | fixed: overall timeout and a 32-connection cap. |
| R17-A4 | `src-tauri/src/legacy.rs:73` | LOW | phase 0 | still open: accept `auth` only from the NW.js origin. It needs real profiles. |

#### Dependency scan (Round 18)

- Tool: `osv-scanner` 2.7.1 (image digest `sha256:a70ffffc2bfd33482953e5d6b64c6fcdb30239717a07b0f0d3ab2859ce3e4cde`) on `package-lock.json` (95 packages) and `src-tauri/Cargo.lock` (539 packages), 2026-12-06.
- Result: no issues. 4 unmaintained-crate notices are filtered by `osv-scanner.toml` as before.
- New crates this round: `tauri-plugin-single-instance`, `tauri-plugin-dialog` (pulls `tauri-plugin-fs`, which is not registered and has no permission), `clap`, `keyring`, `reqwest` + `rustls` (already in the tree via Tauri), `windows-sys` (Windows only, already in the lockfile).

UI check: none, no UI in this phase.

Cost: Astra 3 calls, $0.592 (shell $0.240, launch $0.323, severity $0.030). TypeSafe 2 calls.

Open items: for branch `tauri`:

- Windows and macOS code was never compiled. Run the manual Tauri workflow.
- The Chatty token product decision (L14): the token still goes on the Chatty command line.
- Deferred findings: S12 (phase 2 constraint), L15, L16, L17, and R17-A4.
- The manual desktop checks from phase 0 are still pending.

## Round 19 (2026-12-06): fixes from testing alpha 1 on Windows

- Scope: the fixes from the user testing alpha 1 on Windows, on branch `tauri`. Baseline: `d539ac5e`. Version 3.0.0-alpha.2.
- Commits: `d00f75ae` (notification icon through a patched copy of the plugin), `f55f9622` (icon download retry and error cause chain), `2ac10be5` (version in the title bar), `97040688` (`TAURI_PLAN.md` notes), release `8d0bf3ac`.
- Process: implemented by main. 1 Fable reviewer (the diff is below 200 lines; the plugin copy was checked verbatim with `diff -r`, one hunk differs) and 1 Astra security pass. 2 Jev batches: the implementation choice, then the triage.
- Jev implementation choices: the vendored patched plugin over an own notification command (0.98); webview test-page probes stay a single attempt (retry noul 0.14); the retry policy is sound (0.80).
- Verification in Docker: svelte-check 0 errors and 0 warnings, npm build ok, fmt, clippy `-D warnings` clean, 98 Rust tests. Break-proof: disabling the 5xx retry fails `only_transient_failures_are_retried`.

Ids in this round carry the prefix `W`.

| id | path:line | final sev | raised by | outcome |
|----|-----------|-----------|-----------|---------|
| W1 | `src-tauri/src/icons.rs:337` | LOW | Fable | fixed, `f55f9622` (Jev fix-now 0.75): the new test freed an ephemeral port and then connected to it, so a parallel test could bind it (rare flake). It now connects to `127.0.0.1:1`. |
| W2 | `src-tauri/src/icons.rs:53` | LOW | Fable | fixed, `f55f9622` (Jev 0.73): every reqwest error was transient, including builder errors. Now `transient: !e.is_builder()`. Timeouts stay transient; worst case is 33 s per icon holding 1 of 4 permits. |
| W3 | `src-tauri/Cargo.toml` (`[patch.crates-io]`) | LOW | Fable | won't fix now (Jev more-action 0.31): the scheduled `osv-scanner` no longer reports advisories for `tauri-plugin-notification` itself (path dependency, no registry source). Documented in `TAURI_PLAN.md`. Drop the patch once upstream sets `image_path`. |
| W4 | `src-tauri/src/icons.rs` (error chain) | LOW | Astra | rejected-noise (Jev real 0.22): DNS, proxy and TLS diagnostics appear in the app's own UI and local log, for the same local user, and are needed for diagnosis. |
| W5 | `src-tauri/src/icons.rs` (retry) | LOW | Astra | deferred (Jev fix-now 0.56, unsettled): 429 retries ignore `Retry-After`, permits are held during waits, and queued callers are unbounded. Phase 2 must not block a notification on its icon. |

Astra items "allow-list per attempt, no redirects" and "the vendored copy has no checksum": ok, no finding. The vendored files are tracked as first-party source.

#### Dependency scan (Round 19)

- Tool: `osv-scanner` v2.2.4 (image pinned by digest as in `.github/workflows/dependency-scan.yml`) on `package-lock.json` (95 packages) and `src-tauri/Cargo.lock` (539 packages), 2026-12-06.
- Result: no issues. 4 previously accepted unmaintained-crate advisories are filtered by `osv-scanner.toml` (RUSTSEC-2026-0543, RUSTSEC-2026-0371, RUSTSEC-2026-0370, RUSTSEC-2026-0372).

UI check: none by browser. The title bar version was checked only through svelte-check and the build.

Cost: Astra 1 call, $0.054. TypeSafe 2 calls. Subagents: 1 Fable reviewer, 1 Sonnet merge agent.

Open items: for branch `tauri`:

- W5: honour `Retry-After` and do not block a notification on its icon in phase 2.
- The icon in a real Windows and macOS toast, and the retry, are still unchecked. The patched Windows and macOS code was only compiled in CI and has not run.
- Round 18 open items still apply: L14, S12, L15, L16, L17, R17-A4, and the manual desktop checks.

## Round 20 (2026-12-06): Tauri migration, phase 2 (UI foundation)

- Scope: phase 2 of `TAURI_PLAN.md` on branch `tauri`. Baseline: `0c4f1d54`. Version 3.0.0-alpha.3. Date: 2026-12-06.
- Commits: deps `f9c7b179`. Builder A `883f9c13`, `858a8dca`, `38e5eca0`. Builder B `cace6f95`, `91c1b111`, `e85addd3`, `617b1a14`. Fix round 1: `ce6193cc` (settings), `0ad87378` (auth), `8c25677b` (twitch, streaming), `c6a15750` (ui), `01078464` (test). Fix round 2: `29f30475` (auth), `7f7563db` (twitch), `977c3c91` (settings). Release ``8b4abeda``.
- Process: 2 Fable builders in worktrees. Sonnet risk hunt (20 risks, 17 forwarded to A, 4 to B, all handled). Opus + Fable review per builder, Opus arbiter, 3 Astra passes ($0.18, $0.09, $0.11), 4 Jev batches (storage choice + 3 triage rounds), Fable reviewer on fix round 1.
- Planning: Jev chose an own atomic writer over `tauri-plugin-store` (0.93): the plugin JS API reaches `launch.json` and its save is not atomic. User: delete the spike page, fresh design, placeholder pages.
- Verification: final full `scripts/tauri.sh` green: svelte-check 0 errors 0 warnings, Vitest 80 tests in 12 files, vite build, cargo fmt, clippy -D warnings, 108 Rust tests.

Ids: `A` builder A (settings, auth, twitch, streaming), `B` builder B (ui), `S` security (Astra, arbiter), `V` main, `R` review of fix round 1, `X` Astra on fix round 1, `Y` Astra pass 3.

| id | path:line (at review) | final sev | raised by | outcome |
|----|-----------------------|-----------|-----------|---------|
| A1 | `src/lib/settings/index.svelte.ts:67` | MEDIUM | Opus+Fable | fixed ce6193cc: failed 2.x import saves nothing at startup, retried next start (Jev fix 0.69) |
| A2 | `src/lib/twitch/client.ts:96` | LOW | Opus (arbiter LOW) | fixed 8c25677b: paginate stops on empty page |
| A3 | `src/lib/auth/index.svelte.ts:114` | LOW | Opus+Fable | fixed 0ad87378: cancel during startLogin opens no browser |
| A4 | `src/lib/auth/index.svelte.ts:63` | MEDIUM | Fable, Opus LOW, Astra, arbiter MEDIUM | fixed 0ad87378: epoch guard, restore shows pending (Jev 0.78) |
| A5 | `src/lib/auth/index.svelte.ts:141` | LOW | Opus+Fable, Astra | fixed 0ad87378: storage switch reads current store |
| A6 | `src/lib/settings/index.svelte.ts:71` | LOW | Opus | fixed ce6193cc: corrupt file loads as {} after backup; read error disables saves |
| A7 | `src/lib/twitch/client.ts:62` | LOW | Opus+Fable | fixed 8c25677b: 2xx empty/non-JSON body -> TwitchError |
| A8 | `src/lib/twitch/client.ts:82` | LOW | Fable | deferred: any Helix 401 deletes token, also missing scope; unreachable while login requires all scopes (Jev fix 0.25) |
| A9 | `src/lib/streaming/index.svelte.ts:86` | LOW | Fable | fixed 8c25677b: second changeQuality in flight refused |
| S1 | `src/lib/auth/index.svelte.ts:92` | LOW (design) | Astra HIGH, arbiter LOW | decided in round 21 (user): the Twitch client and token stay in the page, by plan design (Helix client in page as 2.x); Jev confidence 0.00 |
| S2 | `src/lib/auth/index.svelte.ts:138` | LOW | Astra MEDIUM, arbiter LOW | fixed 0ad87378: credential ops on one promise chain |
| S3 | `src-tauri/src/settings.rs:34` | NOISE | Astra MEDIUM, arbiter NOISE | rejected-noise: symlink at .corrupt needs same user account |
| S4 | `src-tauri/src/settings.rs:20` | LOW | Astra MEDIUM, arbiter LOW | deferred: unbounded read, same-user only (Jev 0.27) |
| S5 | `src-tauri/src/settings.rs:59` | LOW | Astra MEDIUM, arbiter LOW | deferred: cap after IPC deserialise, compact vs pretty (Jev 0.22) |
| S6/X5 | `src-tauri/src/settings.rs:45` | LOW-MEDIUM | Astra | decided in round 21 (user): `settings.json.corrupt` stays as is; logout revokes the token (Jev fix 0.71 conf 0.43) |
| S7 | `src/lib/startup.ts:47` | LOW | Astra | deferred: second-launch events unbounded, local user only (Jev 0.24) |
| B1 | `src/lib/hotkeys/index.ts:16` | LOW | Opus+Fable | deferred: hotkey tooltips not reactive to overrides (Jev 0.38) |
| B2 | `src/lib/i18n/messages.ts:43` | LOW | Fable | deferred: zh-HK/zh-Hant -> zh-cn (Jev 0.41) |
| B3 | `src/lib/theme/theme.ts:6` | LOW | Fable | fixed c6a15750: invalid --theme ignored, as 2.x |
| B4 | `src/routes/+layout.svelte:42` | LOW | Opus+Fable | fixed c6a15750: showWindow in finally, layout map not awaited |
| B5 | `src/routes/+layout.svelte:42` | LOW | Opus | fixed c6a15750: saved language loaded before show |
| B6 | `src/routes/user/auth/+page.svelte:8` | NOISE | Opus | fixed c6a15750 anyway: named imports, select shows tokenStorage() |
| V1 | `vite.config.ts` | LOW | main | fixed 01078464: vitest include src/** |
| R1 | `src/lib/auth/index.svelte.ts:162` | MEDIUM | Fable (fix review), regression of round 1 | fixed 29f30475: keyring->file works without keyring service |
| R2 | `src/lib/settings/index.svelte.ts:85` | MEDIUM | Fable (fix review) | fixed 977c3c91: read-error banner, saves disabled visibly |
| R3 | `src/lib/settings/index.svelte.ts:69` | LOW | Fable (fix review) | documented: import retry only until first save (TAURI_PLAN phase 2 results) |
| R4 | `src/lib/auth/index.svelte.ts:75` | LOW | Fable (fix review) | fixed 29f30475: dropped tokens revoked best-effort |
| X2 | `src/lib/auth/index.svelte.ts:68` | MEDIUM | Astra | fixed 29f30475: logout sets auth.error when deleting fails |
| X3 | `src/lib/auth/index.svelte.ts:170` | MEDIUM | Astra | fixed 29f30475: file->keyring with no token clears keyring |
| X4 | `src/lib/auth/index.svelte.ts:137` | LOW | Astra | fixed 29f30475: login error path re-checks epoch |
| X6 | `src/lib/twitch/client.ts` | LOW | Fable (fix review) | fixed 7f7563db: 2xx without data array -> TwitchError |
| Y1 | `src/lib/auth/index.svelte.ts:178` | LOW | Astra HIGH (pass 3) | deferred: needs two failed keyring deletes (Jev real 0.25) |
| Y2 | `src/lib/auth/index.svelte.ts:78` | LOW | Astra MEDIUM (pass 3) | won't fix: file mode ignores keyring delete failure on purpose (Jev real 0.31) |
| Y3 | `src/lib/auth/index.svelte.ts:160` | LOW | Astra MEDIUM (pass 3) | deferred: sub-ms window after cancel IPC (Jev real 0.35) |
| Y4 | `src/lib/auth/index.svelte.ts:214` | LOW | Astra MEDIUM (pass 3) | deferred: logout during startup keyring read deletes but does not revoke (Jev real 0.43, fix 0.68 unsettled) |
| Y5 | `src/lib/auth/index.svelte.ts:225` | NOISE | Astra MEDIUM (pass 3) | rejected-noise: restoreSession runs once (Jev real 0.05) |

#### Dependency scan (Round 20)

- Tool: `osv-scanner` v2.7.1 (image `sha256:a70ffffc2bfd...`) on `package-lock.json` and `src-tauri/Cargo.lock`, 2026-12-06.
- Result: no issues. 4 accepted advisories filtered (RUSTSEC-2026-0543, -0370, -0371, -0372, unchanged).
- New deps: vitest 5.1.2, intl-messageformat 12.2.1, @fontsource/roboto 5.3.1, @fortawesome/free-{solid,regular,brands}-svg-icons 7.3.1.
- Locale check: all 10 converted JSON locales equal the 2.x YAML. The only diffs were PyYAML 1.1 boolean artifacts of the checker.

UI check: none. No window run; the Linux Xvfb browser check is not set up for the shell yet.

Process incident: a fix agent ran `npx prettier --write src` in Docker. It was restored with `git checkout` and the edits were re-applied. No reformatting reached a commit.

Cost: Astra 3 calls, $0.38. TypeSafe: 4 batches.

Open items: for branch `tauri`:

- Decided in round 21: S1 (the token stays in the page) and S6/X5 (`settings.json.corrupt` stays as is; logout revokes the token).
- Deferred: A8, S4, S5, S7, B1, B2, Y1, Y3, Y4. R3 is documented in `TAURI_PLAN.md`. Y2 is won't fix.
- Round 18 and 19 open items still apply: L14, S12, L15, L16, L17, R17-A4, W5, and the manual desktop checks.

## Round 21 (2026-12-06): Tauri migration, phase 3 (routes)

- Scope: phase 3 of `TAURI_PLAN.md` on branch `tauri`: lists, settings, services, channel and watching pages. Baseline: `88e3c1c9` (pre-work: link allowlist, `ExternalLink`, `tLines`). Version 3.0.0-alpha.4. Date: 2026-12-06.
- Commits: integration `e3c3b218` (lists, settings, services merged). Lists `32d161bf`, `83d947fb`, `c63c49d2`, `ad5ea461`. Settings `06befad0`, `1da3cd8d`, `6ba02b0f`, `f9097cf1`, `207fc6d7`, `3ad0502d`. Services `c950c871`, `73f9de9e`, `c702c75f`. Channel `bee872e8`, `7b07c83e`, `37e29325`, `d0d2d47b`, `cd537299`. Cleanup `cfc2161a`. CI `8e90b401`. Release `986f0f97`.
- Process: risk hunt (Fable, 21 risks, all forwarded to the builders before review; all handled, see builder reports). 4 Fable builders: lists, settings and services in parallel, then channel and watching on the merged tree `e3c3b218`. Each unit reviewed by Opus and Fable. 1 Opus arbiter round (6 findings). 2 Astra calls (security hunks, escape location). 2 Jev batches (67 and 13 questions) for severity and fix-now. 1 fix round by 4 fresh Fable fixers.
- User decisions at phase 3 start: the Twitch client and token stay in the page. `settings.json.corrupt` stays as is (logout revokes the token). External links use an allowlist only. These close the two round 20 open items about them (S1 and S6/X5; marked decided in place above).

Ids are local to this round: `S` services, `T` settings, `L` and `O` lists (`O` raised by the Opus reviewer only), `C` channel.

| id | path:line (at review) | final sev | raised by | outcome |
|----|-----------------------|-----------|-----------|---------|
| S1 | `src/lib/notifications/index.svelte.ts:37` | MEDIUM | Fable | rejected-noise: notification clicks work on desktop. The patched plugin dispatches `actionPerformed` (`desktop.rs:81`, `:790`). |
| S2 | `src/lib/notifications/dispatch.ts:60` | MEDIUM | Fable MEDIUM, Opus LOW, Astra LOW; arbiter LOW | fixed, `c950c871` (Jev split high/medium, Astra MEDIUM): the stream title went raw into the body. Linux servers with body markup parse it. The patched plugin now escapes it when the server has body-markup or cannot tell. |
| S3 | `src/lib/notifications/index.svelte.ts:91` | MEDIUM | Fable, Opus (LOW) | fixed, `73f9de9e`: notifications showed after logout or pause, while icons were still loading. |
| S4 | `src/routes/+layout.svelte:121` | LOW | Fable | deferred (Jev real 0.41): close-to-tray reads `isVisible()` after the fact. |
| S5 | `src/routes/+layout.svelte:120` | MEDIUM | Fable, Opus, Astra (LOW) | deferred: a hung page blocks window close. 2.x behaved the same. |
| S6 | `src/routes/+layout.svelte:83` | LOW | Fable, Opus | fixed, `c702c75f`: the debug dialog showed on every pre-release. It now uses the Rust `is_debug_build`. The 2.x daily throttle stays. |
| S7 | `src/lib/notifications/index.svelte.ts:76` | MEDIUM | Fable, Opus (LOW) | fixed, `e3c3b218`: stream-and-chat click opened chat without the chat login. It now uses the stream launcher's chat helper. |
| S8 | `src/routes/+layout.svelte:78` | LOW | Fable, Opus | won't fix: the version record in `localStorage` is accepted by both reviewers. Worst case is one extra changelog dialog. |
| S9 | `src/lib/notifications/index.svelte.ts:16` | LOW | Fable | deferred: with more than 500 live followed streams, notifications repeat (`MAX_PAGES` 5 x 100). |
| S10 | `src-tauri/capabilities/default.json:21` | LOW | Astra | won't fix: `allow-destroy` is needed by the close handler. |
| T1 | `src/lib/settings/launch.svelte.ts:52` | MEDIUM | Fable, Opus | fixed, `06befad0`: `syncAdvanced` wrote `advanced=false` into the launch store after a failed settings load. Rust then stopped applying custom Streamlink parameters. |
| T2 | `src/lib/settings/launch.svelte.ts:29` | MEDIUM | Opus (arbiter AGREE) | fixed, `06befad0`: a failed save reloaded, which synced, which saved again. Endless loop and growing log. |
| T3 | `src/routes/settings/streams/+page.svelte:48` | MEDIUM | Fable, Opus (LOW) | fixed, `1da3cd8d`: a quality value that Rust rejects went blank without a message. |
| T4 | `src/lib/forms/Select.svelte:26` | MEDIUM | Fable, Opus (LOW) | fixed, `6ba02b0f`: a stored value missing from the options showed the first option. Typical after importing a Windows profile on Linux. |
| T5 | `src/routes/settings/channels/+page.svelte:18` | MEDIUM | Fable, Opus (LOW) | fixed, `f9097cf1`: one non-numeric channel key made the Helix lookup fail for every channel. |
| T6 | `src/lib/settings/launch.svelte.ts:41` | LOW | Fable | deferred: `loadLaunch` can apply a stale `get` answer after a save. |
| T7 | `src/lib/settings/index.svelte.ts:115` | LOW | Fable | fixed, `207fc6d7`: `saveFailed` stayed set after a later save worked. |
| T8 | `src/lib/forms/RiskyInput.svelte:15` | MEDIUM | Opus (LOW) | fixed, `3ad0502d`: an unapplied risky draft was lost on navigation. It now asks first. |
| L1 | `src/lib/content/data.ts:31` | HIGH | Fable, Opus | fixed by the merge: the services layout re-runs the loads when auth changes (`src/routes/+layout.svelte:48-53`). Residual: the sign-in hint can flash. LOW, deferred. |
| L2 | `src/lib/streaming/start.ts:57` | MEDIUM | Fable (arbiter LOW) | fixed, `32d161bf`: hide without a tray left the window unreachable. |
| L3 | `src/lib/content/data.ts:121` | MEDIUM | Fable (arbiter LOW) | deferred: team live members load in serial Helix calls. |
| L4 | `src/lib/content/channel.ts:17` | MEDIUM | Fable (arbiter MEDIUM) | deferred: context-menu copy has no user gesture, so it may fail on WebKitGTK. Test live. Use the clipboard-manager plugin if it fails. |
| L5 | `src/lib/streaming/start.ts:77` | MEDIUM | Fable, Opus (LOW) | fixed, `83d947fb`: change quality on an ended stream only reopened the dialog. |
| L6 | `src/lib/streaming/StreamingModal.svelte:50` | LOW | Fable | deferred: the dialog stays on loading if launch throws. |
| L7 | `src/lib/content/menu.ts:38` | MEDIUM | Fable, Opus (LOW) | fixed, `c63c49d2`: context menus were never closed. |
| L8 | `src/lib/settings/schema.ts:244` | LOW | Fable | deferred: search history is not deduped on load. |
| L9 | `src/lib/content/format.ts:64` | LOW | Fable, Opus, Astra | deferred: the user's vodcast regexp runs on titles. Titles are at most 140 chars. |
| O2 | `src/lib/streaming/start.ts:108` | MEDIUM | Opus (arbiter LOW) | fixed, `ad5ea461`: a nested quality change dropped the pick and closed the dialog. `restartStream` is guarded too. |
| O5 | `src/lib/streaming/index.svelte.ts:129` | LOW | Opus | deferred: side effects of a quality-change timeout. |
| O7 | `src/lib/streaming/start.ts:87` | LOW | Opus | deferred: abort timing gaps. |
| O8 | `src/lib/twitch/client.ts:155` | LOW | Opus | fixed, `cfc2161a`: `fetchAll` removed. The rest is used after the channel merge (rejected-noise). |
| O9 | `src/lib/content/pager.ts:23` | MEDIUM | Opus | deferred (Jev fix 0.47): infinite scroll stops after 4 pages. |
| C1 | `src/lib/channel/links.ts:15` | MEDIUM | Fable, Opus (LOW) | fixed, `7b07c83e`: an all-digit login was routed in-app as an id and opened another channel. |
| C2 | `src/routes/channel/[user_id]/+layout.svelte:22` | LOW | Fable | fixed, `37e29325`: settings tab shown for a login param. |
| C3 | `src/lib/channel/links.ts:7` | LOW | Fable | fixed, `bee872e8`: the reserved twitch.tv path list was incomplete. |
| C4 | `src/routes/channel/[user_id]/+layout.ts:20` | MEDIUM | Fable (LOW) | fixed, `d0d2d47b`: a `getChannels` failure killed the page. |
| C5 | `src/routes/watching/+page.ts:5` | MEDIUM | Fable, Opus (LOW) | fixed, `cd537299`: the watching page was not refreshed when a new stream started. |

Counts: 37 findings. Fixed 22, deferred 12, rejected-noise 1, won't fix 2.

Astra items checked, no finding: link allowlist and routes (no open redirect, route injection or look-alike host). Channel writes validate numeric ids.

#### Dependency scan (Round 21)

- Tool: `osv-scanner` v2.7.1 (image `sha256:a70ffffc2bfd33482953e5d6b64c6fcdb30239717a07b0f0d3ab2859ce3e4cde`) on `package-lock.json` (118 packages) and `src-tauri/Cargo.lock` (539 packages), 2026-12-06.
- Result: no issues. 4 known advisories filtered by `osv-scanner.toml`: RUSTSEC-2026-0543 (chrono unmaintained), RUSTSEC-2026-0371 (zbus_names), RUSTSEC-2026-0370 (zvariant), RUSTSEC-2026-0372 (zvariant_derive). The zbus ones are unmaintained sub-crates merged into zbus 6.

UI check: none run. Nothing ran in a real window. Needs a manual check: desktop notification click and Linux markup, context-menu copy (L4), close to tray and hide without tray, lists reload after login, quality change dialog, stream-and-chat click.

Cost: Astra 2 calls. TypeSafe 2 batches (67 and 13 questions).

Open items: for branch `tauri`:

- Deferred: S4, S5, S9, T6, L3, L4, L6, L8, L9, O5, O7, O9, and the sign-in hint flash after L1. L4 needs a live test.
- Round 20 open items still apply: A8, S4, S5, S7, B1, B2, Y1, Y3, Y4 (round 20 ids). S1 and S6/X5 are decided.
- Round 18 and 19 open items still apply: L14, S12, L15, L16, L17, R17-A4, W5, and the manual desktop checks.

## Round 22 (2026-12-06): Tauri migration, phase 4 (updater, CI and release, end-to-end suite)

- Scope: phase 4 of `TAURI_PLAN.md` on branch `tauri`: in-app updater (B1), CI and release workflows with the updater manifest (B2), end-to-end smoke suite (B3). Baseline: `523eba0d`. Version 3.0.0-alpha.5. Release commit `e98c58ad`. Date: 2026-12-06.
- Commits: B1 updater `4d5129e9`, `d4ba05d9`. B2 CI `74bc9cc4`, `604b00a4`, `84707ac5`, `e7e38397`. B3 e2e `e469ee96`, `ebbfbc7d`. Fix commits: B1 `8a6c0177`, B2 `c96e52bf`, `75b46e9b`, B3 `22b99ae6`, `9e5abde0`. Merges `e94e027b`, `27390675`, `ccd253a5`.
- Process: 3 Fable builders in worktrees plus a Sonnet risk hunt. Each unit reviewed by Opus and Fable. 1 Opus arbiter round (6 findings). 2 Jev batches (5 and 64 questions). 3 Astra calls (decision, security pass, final look). 1 fix round by the same builders.
- Decisions at phase 4 start: the signing key is generated in Docker into gitignored `.secrets/`, the public key is committed, and the user moves the private key and password to the GitHub secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` plus an offline copy, then deletes the local one. Linux ships AppImage and tar.gz only. The release job leaves a draft. The app identifier is kept. Jev batch 1: updater through own Rust commands (1.0), own fetch WebDriver client without WebdriverIO (1.0), no ESLint (noul 0.16). Endpoint choice (Jev 0.6, confidence 0.2) and portable marker file (0.66, confidence 0.32) went to Astra 1, which chose a fixed manifest release (0.99) and the marker file (0.95). Astra disagreed with Jev on the endpoint, so the user chose the fixed manifest release `updater`: `latest.json` for stable, `beta.json` for all, and a prerelease app reads `beta.json`.

Ids are local to this round: `U` updater (B1), `C` CI and release (B2), `E` end-to-end (B3), `X` extra (Astra 3 and one cross-unit reviewer item). Severity is the top Jev level (arbiter verdict where it adjusted, Astra where Jev had confidence 0.0 or the triage names it). Jev confidence under 0.5 is noted.

| id | path:line (at review) | final sev | raised by | outcome |
|----|-----------------------|-----------|-----------|---------|
| U1 | `src/lib/modal/NewReleaseModal.svelte:39` | LOW | Opus MEDIUM; arbiter LOW | fixed, `8a6c0177`: Esc or dialog cancel closed the modal while the install kept running headless. `close` is a no-op while installing. |
| U2 | `src/lib/modal/NewReleaseModal.svelte:29` | LOW | Opus; arbiter LOW | fixed, `8a6c0177`: `saveSettings().catch(() => {})` hid a failed write and still installed. The `.catch` is gone, so the error shows and the install stops. |
| U3 | `src-tauri/src/updater.rs:120` | MEDIUM (Jev conf 0.53) | Opus, Fable (window-state, `updater.rs:105`) | fixed, `8a6c0177`: the own `on_before_exit` hook replaced the plugin default, so the tray icon stayed and window state was not saved on Windows. |
| U4 | `src-tauri/src/updater.rs:158` | HIGH (Jev conf 0.31; both reviewers LOW) | Opus, Fable | fixed, `8a6c0177`: on Windows a failed installer start left the app running without streams and without the single-instance lock. |
| U5 | `src-tauri/src/updater.rs:28` | LOW | Opus | fixed, `8a6c0177`: dead `UpdateInfo.date` removed. |
| U6 | `src-tauri/permissions/updater.toml:1` | LOW | Opus, Fable | fixed, `8a6c0177`: the two update commands now use the `build.rs` `AppManifest` like the other commands. |
| U7 | `src-tauri/Cargo.toml:24` | MEDIUM | Opus | fixed, `8a6c0177`: `default-features = false` dropped `system-proxy`, so checks failed behind a system proxy. |
| U8 | `src-tauri/src/updater.rs:68` | MEDIUM | Opus | fixed, `8a6c0177`: macOS app run from a read-only DMG or a translocated copy was offered "Install and restart". It falls back to the download link. |
| U9 | `src-tauri/src/updater.rs:16` | MEDIUM | Fable (LOW) | fixed, `8a6c0177`: one 600 s timeout bounded check and download, so slow links could never update. |
| U10 | `src-tauri/src/updater.rs` (manifest URL check) | MEDIUM | Astra 2 (Jev LOW, confidence 0.0) | fixed, `8a6c0177`: artifact URLs from the unsigned manifest must start with the release download prefix. Blocks SSRF and oversize downloads before the signature check. |
| U11 | `src-tauri/src/updater.rs` (`update_check`) | LOW | Astra 2 (Jev HIGH, confidence 0.14) | fixed, `8a6c0177`: no in-flight guard, so a compromised page could start concurrent 600 s checks. |
| C1 | `.github/workflows/dependency-scan.yml:4` | MEDIUM | Fable; arbiter AGREE MEDIUM | deferred (user decision): `schedule` runs only from the default branch `master`, which keeps its own older scan. The `tauri` lockfiles get the weekly scan only after cutover. Push and pull request scans still run. |
| C2 | `.github/workflows/tauri.yml:127` | LOW | Fable MEDIUM; arbiter LOW | rejected-noise (Jev real 0.12): the same Build step already ran on Windows before. `shell: bash` was added anyway as hardening, see C9. |
| C3 | `.github/workflows/updater-manifest.yml:4` | MEDIUM | Opus, Fable | fixed, `75b46e9b`: promoting a pre-release fires `released`, not `published`, so `latest.json` missed the version. `released` is now a trigger. |
| C4 | `.github/workflows/updater-manifest.yml:17` | MEDIUM | Opus, Fable | deferred (Jev fix 0.36): three quick publishes drop the middle pending run. Manual `workflow_dispatch` heals it. Documented. |
| C5 | `.github/workflows/updater-manifest.yml:89` | MEDIUM | Opus | deferred (Jev fix 0.46): `--clobber` leaves a short 404 window. Documented. |
| C6 | `.github/workflows/updater-manifest.yml:33` | LOW | Fable; Astra 2 HIGH | fixed (comment only), `75b46e9b`: Jev LOW (exploit needs repo write). The wrong comment that the job never runs tag-picked code was deleted. |
| C7 | `.github/workflows/tauri.yml:130` | LOW | Fable, Astra 2 | fixed, `c96e52bf`: the release guard now also fails on a set `VITE_TWITCH_ORIGIN`, not only on a `127.0.0.1` literal in `build/`. |
| C8 | `.github/workflows/tauri.yml:124` | HIGH (Jev conf 0.08; reviewer LOW) | Fable | fixed, `c96e52bf`: the signing secrets came with the whole build. Tag builds now use the protected `release` environment and dispatch builds are unsigned. |
| C9 | `.github/workflows/tauri.yml:84` | MEDIUM | Fable | fixed, `c96e52bf`: `build` needs `test`, `e2e-linux` and `e2e-windows`. The Windows Build step also sets `shell: bash`. |
| E1 | `e2e/smoke.test.mjs:33` | LOW | Opus, Fable; arbiter AGREE LOW | fixed, `9e5abde0`: a marker file lets a later run reclaim a stale e2e config dir, and cleanup is registered right after `mkdirSync`. |
| E2 | `e2e/smoke.test.mjs:20` | LOW | Opus MEDIUM; arbiter LOW | fixed, `9e5abde0`: the guard and cleanup now cover `%LOCALAPPDATA%\<identifier>`. |
| E3 | `src/lib/twitch/client.ts:3` | LOW | Opus, Fable, Astra 3 | fixed, `22b99ae6`: the override is read only when `import.meta.env.MODE === "e2e"`. |
| E4 | `e2e/smoke.test.mjs:69` | LOW | Opus, Fable | fixed, `9e5abde0`: port 4444 is probed and a dead driver fails at once. |
| E5 | `e2e/smoke.test.mjs:68` | LOW | Opus, Fable | deferred: `msedgedriver` may stay running after a local Windows run. Unverified on Windows. |
| E6 | `e2e/webdriver.mjs:4` | LOW | Fable | fixed, `9e5abde0`: WebDriver fetch has a timeout. |
| X1 | `src-tauri/tauri.conf.json:30` | MEDIUM | Fable (B2 review) | disproved: the B1 branch sets `bundle.createUpdaterArtifacts` and the pubkey (`b1.diff`). Cross-unit, the merged tree has both. |
| X2 | `src-tauri/src/updater.rs` (plugin compares advertised version only) | HIGH | Astra 3 | deferred: downgrade replay through an unsigned manifest needs repo write. Known and accepted, documented as an open item. |
| X3 | `src/lib/twitch/client.ts` (`.env` sets `VITE_TWITCH_ORIGIN`) | MEDIUM | Astra 3 | disproved: the override is read only in mode `e2e` (E3 fix `22b99ae6`). A production build uses mode `production`. |

Counts: 29 findings (the Jev state carried 26 ids: 11 U, 9 C, 6 E). Fixed 21 (20 plus C6 comment only), deferred 5 (C1, C4, C5, E5, X2), rejected-noise 1 (C2), disproved 2 (X1, X3).

Risk hunt (Sonnet, verified by main):

| id | unit | outcome |
|----|------|---------|
| R1 | B1 | confirmed and sent: `AppHandle::restart` on the main thread skips `RunEvent::Exit`, so `Launch::shutdown` did not run. Explicit shutdown through `spawn_blocking`. |
| R2 | B1 | confirmed and sent: the Windows install runs `on_before_exit` and then `std::process::exit(0)`. Download first, then stop streams. |
| R3 | B1 | rejected for Linux and macOS: `cleanup_before_exit` releases the single-instance lock before the restart spawns. |
| R4 | B1 | confirmed and sent: restart must not go through close-to-tray. |
| R5 | B1 | confirmed and sent: a non-writable AppImage is not installable. |
| R6 | B1 | confirmed and sent: macOS ad-hoc signature versus keychain after an update is a doc note. |
| R7-R10 | B2 | confirmed and sent: manifest keys, publish trigger, concurrency and no-downgrade, injection, secrets and cache. |
| R11 | B3, B2 | confirmed and sent: the override is compile-time only, and the release guard greps `127.0.0.1`. |
| R12 | B1 | confirmed and sent: flush pending settings saves before install. Atomic writers: no corruption, only a tmp orphan. |
| R13 | B1 | confirmed and sent: snooze persists. |
| R14 | B3 | confirmed and sent: mock port. |

Astra checks: call 1 decision (endpoint, marker file), call 2 security pass (C6 HIGH, U10 MEDIUM, U11 LOW, C7 and E3 LOW), call 3 final look (X2 HIGH, X3 MEDIUM).

#### Dependency scan (Round 22)

- Tools: `osv-scanner` (image `sha256:a70ffffc2bfd33482953e5d6b64c6fcdb30239717a07b0f0d3ab2859ce3e4cde`) on `package-lock.json` (118 packages) and `src-tauri/Cargo.lock` (556 packages); `cargo-audit` 0.23.0. Date 2026-12-06.
- Result: osv-scanner no issues, 4 allowed unmaintained advisories filtered. cargo-audit 0 vulnerabilities, 4 allowed warnings: RUSTSEC-2026-0370, RUSTSEC-2026-0371, RUSTSEC-2026-0372, RUSTSEC-2026-0543.

Verification: full check green: 227 Vitest tests, 115 Rust tests plus 7 plugin tests, 9 `node:test`, svelte-check 0 errors and 0 warnings, clippy, fmt. End-to-end suite: 1 pass. actionlint and shellcheck clean (builder runs).

UI check: none run. Nothing ran in a real window. The updater was never tested with a real install.

Cost: Astra 3 calls, $0.328 total ($0.052, $0.158, $0.118). TypeSafe 2 batches (5 and 64 questions).

Open items: for branch `tauri`:

- Never run yet: the release and manifest workflows, the Windows end-to-end job (`EDGEWEBDRIVER` path, driver version), a real update on any system, the Windows installer hook. This needs a push and a test tag.
- Scheduled scans run only from the default branch `master`, which keeps its own older scan, so until the cutover the `tauri` lockfiles are scanned only on push and pull request (MEDIUM, user decision, C1).
- The manifest is unsigned: someone with write access to the release assets could offer an older signed build as a newer version (X2). Three quick publishes can drop the middle manifest run (C4); `--clobber` leaves a short 404 gap (C5); on a `release` event the manifest job runs the tag's copy of its script. msedgedriver may stay running after a local Windows run (E5). Tauri downloads linuxdeploy at build time without a pin. `cargo audit` and `osv-scanner` skip the patched notification plugin. The `e2e-linux` job builds the Docker image on every run. The 2.x `--versioncheck` flag has no replacement.
- Round 21 and earlier open items still apply.

## Round 23 (2026-12-06): Tauri migration, phase 5 (cutover)

- Scope: phase 5 of `TAURI_PLAN.md` on branch `tauri`: remove the NW.js app and its build tooling, rewrite README and CONTRIBUTING, release 3.0.0-beta.1. Baseline: `18856793`. Version 3.0.0-beta.1. Date: 2026-12-06.
- Commits: `72571753` chore: remove the NW.js app and its build tooling; `ed31fe1b` chore(i18n): remove unused about page keys; `adb78d88` fix(about): link the changelog to the releases page; `70b7468f` docs: rewrite README and CONTRIBUTING for the Tauri app; `73e7d772` chore(release): 3.0.0-beta.1.
- Process: 1 Fable builder plus one fix round by the same builder. 1 Fable reviewer (docs-only diff, no signature or data-flow change). Main verified every reviewer finding against code, so no arbiter round. 2 Jev batches. No Astra: no security-sensitive code changed.
- GitHub setup done by main: environment `release` with a deployment rule for tags `v*`, secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (public key verified against `tauri.conf.json`), Issues enabled on the fork.

Ids are local to this round (`P5`). P5-1 to P5-4 were raised by the Fable reviewer, P5-5 to P5-7 by the builder, P5-8 came from the first Windows end-to-end CI run. Severity is the Jev level.

| id | path:line | final sev | raised by | outcome |
|----|-----------|-----------|-----------|---------|
| P5-1 | `README.md:61`, `CONTRIBUTING.md:63` | MEDIUM | Fable (Jev real 0.93, fix now 0.76) | fixed: the Linux tar.gz requirement omitted `libayatana-appindicator3`, which the tray needs. |
| P5-2 | `CHANGELOG.md` (Removed list) | MEDIUM | Fable (Jev real 0.90, fix now 0.68) | fixed: the list lacked `--logfile`, a 2.x flag that clap now ignores silently (`ignore_errors`). |
| P5-3 | locales `routes.about.about.platform`, `arch`, `built` | LOW | Fable (Jev real 0.75, fix now 0.58) | fixed, `ed31fe1b`: the keys were unused and are removed. |
| P5-4 | `CONTRIBUTING.md:47` | LOW | Fable (Jev real 0.87, fix now 0.70; score position 1.71) | fixed: the comment listed fewer checks than `scripts/tauri.sh` runs. |
| P5-5 | `.github/ISSUE_TEMPLATE/*` | LOW | builder (Jev fix now 0.84) | fixed: the templates pointed at upstream and said development had ceased. |
| P5-6 | `src/config/main.json` | LOW | builder (Jev fix now 0.87) | fixed, `adb78d88`: the changelog URL used `blob/master`, which shows the 2.x changelog. It links the releases page. |
| P5-7 | `CONTRIBUTING.md` (PR steps) | LOW | builder (Jev fix now 0.76) | fixed: the steps named upstream and `master`. |
| P5-8 | `.github/workflows/tauri.yml` (Windows end-to-end job) | MEDIUM | first CI run (Jev fix now 0.33) | fixed in round 24. Was deferred: `POST /session` hits the 30 s fetch timeout and `tauri-driver` logs `hyper::Error(IncompleteMessage)`. Suspected `msedgedriver` and WebView2 runtime version mismatch, unconfirmed. Does not block release builds: `build` needs only `test` and `e2e-linux`. |

Counts: 8 findings. Fixed 7, deferred 1.

#### Dependency scan (Round 23)

- Tool: `osv-scanner` (image `sha256:a70ffffc2bfd33482953e5d6b64c6fcdb30239717a07b0f0d3ab2859ce3e4cde`, same as CI) on `package-lock.json` and `src-tauri/Cargo.lock`, 2026-12-06.
- Result: no issues, 4 known ignores filtered.

Verification (Docker, final tree): svelte-check 0 errors and 0 warnings; 9 script tests, 227 Vitest tests, 115 Rust tests and 7 notification plugin tests pass; cargo fmt and clippy clean.

UI check: none run. No UI behaviour changed beyond the removed unused keys.

Cost: TypeSafe 2 batches. Astra 0 calls.

Open items: for branch `tauri`:

- P5-8: fixed in round 24.
- `.secrets/` is still local until the user makes an offline copy of the private key and password, then deletes it. The GitHub side is resolved: environment `release` and both signing secrets now exist (round 22 decision).
- Manual beta test matrix (`TAURI_PLAN.md` phase 5 results).
- Merge `tauri` to `master` and switch the CI `branches:` filter after the betas. Scheduled scans (C1, round 22) stay limited until then.
- The release and updater manifest workflows run for the first time on the `v3.0.0-beta.1` tag.
- Round 22 and earlier open items still apply.

## Round 24 (2026-12-06): Windows end-to-end job

- Scope: P5-8, the failing Windows end-to-end CI job. Baseline: `2d07a219`. Version unchanged (3.0.0-beta.1): only the e2e suite, its debug-build config, CI and docs change; no shipped artifact. Date: 2026-12-06.
- Cause, from a diagnostic run on a temporary branch: msedgedriver, Edge and the WebView2 runtime are all 158.0.4370.45 on `windows-latest`, so not a version mismatch. msedgedriver ended with `session not created: DevToolsActivePort file doesn't exist` after 60 s, hidden by the suite's 30 s fetch timeout. The app started alone with `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222` opened no port: WebView2 150+ ignores `WEBVIEW2_*` variables in elevated processes, and CI runners are elevated.
- Fix: `src-tauri/tauri.e2e.conf.json` opens WebView2 port 47812 through the window's `additionalBrowserArgs` (WebView2 API, honoured when elevated). On Windows the suite starts the app and msedgedriver itself and attaches with `debuggerAddress`; `tauri-driver` is no longer installed in that job. `e2e/build.mjs` checks that the e2e windows equal the production windows plus that key. Session timeout 120 s, test timeout 300 s.
- Process: main diagnosed and fixed; 1 Fable reviewer (test and CI only, under 200 lines). No Jev batch and no Astra: four LOW findings, verified by main against code, three cheap fixes applied, one left to the user. No security-sensitive code changed; the debugging port exists only in the e2e debug build.

| id | path:line | final sev | raised by | outcome |
|----|-----------|-----------|-----------|---------|
| R24-1 | `e2e/webdriver.mjs:22` | LOW | Fable | fixed: 120 s session plus two 30 s start waits equalled the 180 s test timeout, so a driver hang reported a test timeout, not the WebDriver error. Test timeout 300 s. |
| R24-2 | `TAURI_PLAN.md` (open items) | LOW | Fable | fixed: E5 (round 22, `msedgedriver` may stay running after a local Windows run) is obsolete, the suite now starts and kills msedgedriver itself. Sentence removed. |
| R24-3 | `.github/workflows/tauri.yml` (`build.needs`) | LOW | Fable | won't fix here: release builds need `test` and `e2e-linux` only, so a red Windows e2e job does not block a tag. Pre-existing design, user decision. |
| R24-4 | `TAURI_PLAN.md` (end-to-end reference) | LOW | Fable | fixed: the text implied `e2e:build` enforces the wry default flags; it compares the windows without `additionalBrowserArgs`. Reworded. |

Counts: 4 findings. Fixed 3, won't fix 1. Round 22 E5 is obsolete.

Verification: Linux end-to-end in Docker passes. Windows end-to-end on `windows-latest` passed with this code on the temporary branch (6.1 s); the `tauri` push run is the final check.

Open items: none new. Round 23 open items still apply, except P5-8.
