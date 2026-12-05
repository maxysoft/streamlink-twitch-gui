#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
dockerfile="$root/scripts/test.Dockerfile"
image="stgui-test:$(sha256sum "$dockerfile" | cut -c1-12)"
checkout=$(printf %s "$root" | sha256sum | cut -c1-12)
lockdir=$(git -C "$root" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || echo "$root")
yarncache=/usr/local/share/.cache/yarn
volumes=(
	-v "stg-node-modules-$checkout:/app/node_modules"
	-v stg-cache:/app/build/cache
	-v "stg-yarncache:$yarncache"
)

if (( $# == 0 )); then
	set -- sh -c '
		yarn install --frozen-lockfile --no-progress --non-interactive \
		&& yarn run eslint Gruntfile.js eslint.config.js build/tasks \
		&& xvfb-run --auto-servernum yarn run grunt test:coverage \
		&& yarn run grunt webpack:i18n \
		&& yarn run grunt clean:tmp_prod webpack:prod
	'
fi

user=()
if [[ $(docker info -f '{{.SecurityOptions}}') != *rootless* ]]; then
	user=(-u "$(id -u):$(id -g)" -e HOME=/tmp)
fi

exec 9>"$lockdir/stgui-test.lock"
if ! flock -w 540 9; then
	echo "Timed out after 540 s waiting for another scripts/test.sh run (lock: $lockdir/stgui-test.lock)" >&2
	exit 1
fi

docker image inspect "$image" >/dev/null 2>&1 \
	|| docker build -q -t "$image" - < "$dockerfile"

mkdir -p "$root/node_modules" "$root/build/cache"

if (( ${#user[@]} )); then
	docker run --rm -v "$root:/app" "${volumes[@]}" "$image" sh -c '
		find /app -path /app/node_modules -prune -o -path /app/build/cache -prune -o -uid 0 -exec chown -h "$1" {} +
		find /app/node_modules /app/build/cache "$2" \( ! -uid "${1%:*}" -o ! -gid "${1#*:}" \) -exec chown -h "$1" {} +
	' sh "$(id -u):$(id -g)" "$yarncache"
fi

docker run --rm --init \
	--name stgui-test \
	"${user[@]}" \
	-v "$root:/app" \
	"${volumes[@]}" \
	-w /app \
	-e CI=true \
	-e TINI_KILL_PROCESS_GROUP=1 \
	-e YARN_CACHE_FOLDER="$yarncache" \
	"$image" \
	"$@"
