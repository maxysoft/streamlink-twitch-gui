#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if (( $# != 2 )); then
	echo "Usage: $0 <Windows|Linux|macOS> <version>" >&2
	exit 2
fi

os=$1
name="streamlink-twitch-gui-$2"
target=src-tauri/target
portable=dist/streamlink-twitch-gui

rm -rf dist
mkdir -p "$portable"
cp LICENSE "$portable/"

case "$os" in
	Windows)
		cp "$target"/release/bundle/nsis/*-setup.exe "dist/$name-windows-x64-setup.exe"
		cp "$target"/release/bundle/nsis/*-setup.exe.sig "dist/$name-windows-x64-setup.exe.sig"
		cp "$target/release/streamlink-twitch-gui.exe" "$portable/"
		touch "$portable/portable"
		(cd dist && 7z a -tzip "$name-windows-x64-portable.zip" streamlink-twitch-gui)
		;;
	Linux)
		cp "$target"/release/bundle/appimage/*.AppImage "dist/$name-linux-x86_64.AppImage"
		cp "$target"/release/bundle/appimage/*.AppImage.sig "dist/$name-linux-x86_64.AppImage.sig"
		cp "$target/release/streamlink-twitch-gui" "$portable/"
		tar -czf "dist/$name-linux-x86_64.tar.gz" -C dist streamlink-twitch-gui
		;;
	macOS)
		bundle=$target/universal-apple-darwin/release/bundle
		cp "$bundle"/dmg/*.dmg "dist/$name-macos-universal.dmg"
		cp "$bundle"/macos/*.app.tar.gz "dist/$name-macos-universal.app.tar.gz"
		cp "$bundle"/macos/*.app.tar.gz.sig "dist/$name-macos-universal.app.tar.gz.sig"
		;;
	*)
		echo "Unknown OS: $os" >&2
		exit 2
		;;
esac

rm -rf "$portable"
ls -l dist
