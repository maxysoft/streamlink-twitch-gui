#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
dockerfile="$root/scripts/test.Dockerfile"
image="stgui-test:$(sha256sum "$dockerfile" | cut -c1-12)"
checkout=$(printf %s "$root" | sha256sum | cut -c1-12)
lockdir=$(git -C "$root" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || echo "$root")

if (( $# == 0 )); then
	set -- sh -c '
		yarn install --frozen-lockfile --no-progress --non-interactive \
		&& yarn run eslint Gruntfile.js eslint.config.js build/tasks \
		&& xvfb-run --auto-servernum yarn run grunt test:coverage \
		&& yarn run grunt webpack:i18n \
		&& yarn run grunt clean:tmp_prod webpack:prod
	'
fi

exec 9>"$lockdir/stgui-test.lock"
if ! flock -w 540 9; then
	echo "Timed out after 540 s waiting for another scripts/test.sh run (lock: $lockdir/stgui-test.lock)" >&2
	exit 1
fi

docker image inspect "$image" >/dev/null 2>&1 \
	|| docker build -q -t "$image" - < "$dockerfile"

mkdir -p "$root/node_modules" "$root/build/cache"

docker run --rm --init \
	--name stgui-test \
	-v "$root:/app" \
	-v "stg-node-modules-$checkout:/app/node_modules" \
	-v stg-cache:/app/build/cache \
	-v stg-yarncache:/usr/local/share/.cache/yarn \
	-w /app \
	-e CI=true \
	-e TINI_KILL_PROCESS_GROUP=1 \
	-e HOST_IDS="$(id -u):$(id -g)" \
	"$image" \
	bash -c '
		trap : INT TERM
		rc=0
		"$@" || rc=$?
		if [ "$(stat -c %u /app)" != 0 ]; then
			find /app -path /app/node_modules -prune -o -path /app/build/cache -prune -o -uid 0 -exec chown -h "$HOST_IDS" {} +
		fi
		exit $rc
	' bash "$@"
