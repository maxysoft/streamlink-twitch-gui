#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

package=$(node -p 'require("./package.json").version')
cargo=$(grep -m1 -oP '^version = "\K[^"]+' src-tauri/Cargo.toml || true)
changelog=$(grep -m1 -oP '^## \[v\K[^\]]+' CHANGELOG.md || true)

status=0
if [[ "$package" != "$cargo" ]]; then
	echo "::warning::package.json version ${package} does not match src-tauri/Cargo.toml version ${cargo:-<none>}"
	status=1
fi
if [[ "$package" != "$changelog" ]]; then
	echo "::warning::package.json version ${package} does not match newest CHANGELOG.md heading ${changelog:-<none>}"
	status=1
fi
(( status )) || echo "version ${package}"
