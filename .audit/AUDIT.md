# Audit

- Date: 2026-11-30
- Baseline: `35859bf3` (identical to `streamlink/streamlink-twitch-gui` master)
- Version: 2.5.3
- Process: update check only, no code changed. Outdated check with `npm-check-updates` 17.1.14, CVE scan with `osv-scanner` v2.2.4, both in Docker.

## Findings

| id | path | severity | outcome |
|----|------|----------|---------|
| D1 | `build/tasks/configs/nwjs.js` | HIGH | open: NW.js 0.83.0 ships an old Chromium; latest is 0.121.0. It is the app runtime, so its browser CVEs ship with every build. |
| D2 | `yarn.lock` (`jquery@3.3.1`, from `ember-source@3.7.1`) | MEDIUM | open: XSS advisories, fixed in 3.4.0/3.5.0. Bundled into the app. Reachable only where jQuery parses untrusted HTML. |
| D3 | `package.json` (`bootstrap@3.3.1`) | LOW | open: XSS advisories affect Bootstrap's JS plugins; the app uses its styles only. |
| D4 | `yarn.lock` build-time deps | LOW | open: `babel-traverse@6.26.0` (critical, no fix), `extract-zip@1.7.0`, `request@2.88.0`, `node-fetch@1.1.0`, `uuid@3.3.2`, `tough-cookie@2.4.3`, `nanoid@3.3.16`, `@babel/helpers@7.14.0`, `ajv`, `colord`, `diff`, `path-to-regexp`, `yaml`. Build and test tooling only, not shipped. |

## Supply chain gaps

- `ember-localstorage-adapter` comes from a GitHub branch (`#update-ember-latest`), not a commit SHA or tag.
- CI has no scheduled job, so new CVEs in unchanged dependencies go unnoticed. Dependabot is configured.
- Version 2.5.3 is unchanged since 2024-11-04 although dependency and toolchain bumps landed since then.

## Dependency scan

- Tools: `osv-scanner` v2.2.4 on `yarn.lock`, `npm-check-updates` 17.1.14 on `package.json`.
- Result (2026-11-30): 17 packages affected by 27 advisories (1 critical, 6 high, 18 medium, 2 low). Outdated: 3 patch, 14 minor, 32 major, 4 zero-major.

## Round 2 (2026-11-30): Node 26 check

- Docker probe, unchanged repo, `node:26.12.1-bookworm` and `node:22-bookworm` with Yarn 1.22.22: `yarn install`, `grunt test:coverage` (3835 assertions), `webpack:i18n`, `webpack:prod` all pass on both.
- Same repo with NW.js 0.121.0 (Node 26.12.1, Chromium 158): all 3835 assertions pass. Runtime warnings: DEP0040 (`punycode` built-in, `src/app/utils/linkparser.js`) and DEP0169 (`url.parse()`, `src/app/utils/node/fs/download.js`, `src/app/utils/node/http/HttpServer.js`).
- Jev decisions (1 call): keep Yarn classic (0.99), keep the `nw-builder` fork (0.89), Babel 8 and ESLint 10 wait for the Ember migration (noul 0.24), Node 26 switch first (noul 0.75).
- User decisions: drop 32-bit Linux builds; Ember migration is a separate project.
- Plan: `UPGRADE_PLAN.md`.
