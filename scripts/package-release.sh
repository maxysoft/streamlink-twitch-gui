#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if (( $# != 3 )) || [[ "$3" != true && "$3" != false ]]; then
	echo "Usage: $0 <Windows|Linux|macOS> <version> <signed: true|false>" >&2
	exit 2
fi

os=$1
name="streamlink-twitch-gui-$2"
signed=$3
target=src-tauri/target
portable=dist/streamlink-twitch-gui

updatable() {
	if (( $# != 2 )); then
		echo "Expected exactly one bundle for $name-${*: -1}" >&2
		exit 1
	fi
	cp "$1" "dist/$name-$2"
	if [[ "$signed" == true ]]; then
		cp "$1.sig" "dist/$name-$2.sig"
	fi
}

rm -rf dist
mkdir -p "$portable"
cp LICENSE "$portable/"

case "$os" in
	Windows)
		updatable "$target"/release/bundle/nsis/*-setup.exe windows-x64-setup.exe
		cp "$target/release/streamlink-twitch-gui.exe" "$portable/"
		touch "$portable/portable"
		(cd dist && 7z a -tzip "$name-windows-x64-portable.zip" streamlink-twitch-gui)
		;;
	Linux)
		updatable "$target"/release/bundle/appimage/*.AppImage linux-x86_64.AppImage
		cp "$target/release/streamlink-twitch-gui" "$portable/"
		tar -czf "dist/$name-linux-x86_64.tar.gz" -C dist streamlink-twitch-gui
		;;
	macOS)
		bundle=$target/universal-apple-darwin/release/bundle
		cp "$bundle"/dmg/*.dmg "dist/$name-macos-universal.dmg"
		if [[ "$signed" == true ]]; then
			updatable "$bundle"/macos/*.app.tar.gz macos-universal.app.tar.gz
		fi
		;;
	*)
		echo "Unknown OS: $os" >&2
		exit 2
		;;
esac

rm -rf "$portable"
ls -l dist
