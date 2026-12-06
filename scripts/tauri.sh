#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
dockerfile="$root/scripts/tauri.Dockerfile"
image="stgui-tauri:$(sha256sum "$dockerfile" | cut -c1-12)"
checkout=$(printf %s "$root" | sha256sum | cut -c1-12)
lockdir=$(git -C "$root" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || echo "$root")
caches=(/usr/local/cargo/registry /usr/local/cargo/git /npm-cache)
volumes=(
	-v "stgt-node-modules-$checkout:/app/node_modules"
	-v "stgt-target-$checkout:/app/src-tauri/target"
	-v "stgt-cargo-registry:${caches[0]}"
	-v "stgt-cargo-git:${caches[1]}"
	-v "stgt-npm-cache:${caches[2]}"
)

if (( $# == 0 )); then
	set -- sh -c '
		node --test "scripts/*.test.mjs" \
		&& npm ci --no-audit --no-fund \
		&& npm run check \
		&& npm test \
		&& npm run build \
		&& cd src-tauri \
		&& cargo fmt --check \
		&& cargo clippy --all-targets --locked -- -D warnings \
		&& cargo test --locked \
		&& cargo test --locked --manifest-path patches/tauri-plugin-notification/Cargo.toml --target-dir target --lib
	'
fi

user=()
if [[ $(docker info -f '{{.SecurityOptions}}') != *rootless* ]]; then
	user=(-u "$(id -u):$(id -g)" -e HOME=/tmp)
fi

exec 9>"$lockdir/stgui-tauri.lock"
if ! flock -w 540 9; then
	echo "Timed out after 540 s waiting for another scripts/tauri.sh run (lock: $lockdir/stgui-tauri.lock)" >&2
	exit 1
fi

docker image inspect "$image" >/dev/null 2>&1 \
	|| docker build -q -t "$image" - < "$dockerfile"

mkdir -p "$root/node_modules" "$root/src-tauri/target"

if (( ${#user[@]} )); then
	docker run --rm -v "$root:/app" "${volumes[@]}" "$image" sh -c '
		owner=$1; shift
		find /app -path /app/node_modules -prune -o -path /app/src-tauri/target -prune -o -uid 0 -exec chown -h "$owner" {} +
		find /app/node_modules /app/src-tauri/target "$@" \( ! -uid "${owner%:*}" -o ! -gid "${owner#*:}" \) -exec chown -h "$owner" {} +
	' sh "$(id -u):$(id -g)" "${caches[@]}"
fi

docker run --rm --init \
	--name "stgui-tauri-$checkout" \
	"${user[@]}" \
	-v "$root:/app" \
	"${volumes[@]}" \
	-w /app \
	-e CI=true \
	-e npm_config_cache=/npm-cache \
	-e TINI_KILL_PROCESS_GROUP=1 \
	"$image" \
	"$@"
