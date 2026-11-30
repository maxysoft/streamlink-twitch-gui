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
