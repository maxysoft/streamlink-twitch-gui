#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

package=$(node -p 'require("./package.json").version')
changelog=$(grep -m1 -oP '^## \[v\K[^\]]+' CHANGELOG.md || true)

if [[ "$package" != "$changelog" ]]; then
	echo "package.json version ${package} does not match newest CHANGELOG.md heading ${changelog:-<none>}" >&2
	exit 1
fi
echo "version ${package}"
