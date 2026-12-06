#!/usr/bin/env bash
set -euo pipefail

exec "$(dirname "$0")/tauri.sh" sh -c '
	npm ci --no-audit --no-fund \
	&& npm run e2e:build \
	&& WEBKIT_DISABLE_COMPOSITING_MODE=1 xvfb-run -a npm run e2e
'
