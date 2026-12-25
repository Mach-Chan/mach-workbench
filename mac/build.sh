#!/bin/bash
# Builds Mach.app: a small Mac app around the page of the workbench.
#
#   mac/build.sh
#
#   MACH_PROGRAM   folder with server.mjs, bin/ctl.sh and public (default: the folder above this one)
#   MACH_ADDRESS   its address on this computer            (default http://127.0.0.1 and the port in config/local.json, or 18924)
#   APP_DIR        where the app goes                      (default ./Mach.app)
#   BUNDLE_ID      bundle identifier                       (default com.firstmate.mach.app)
#   SCRATCH        folder for intermediate files           (default ./.build)
#   DRIVER=1       a build for the off-screen tests: takes commands, never shows anything
#
# Address and folder are only the values for the first start. After that the settings file counts:
# ~/Library/Application Support/Mach/settings.json
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
PROGRAM="$(cd "${MACH_PROGRAM:-$HERE/..}" && pwd)"
PORT="$(plutil -extract port raw -o - "$PROGRAM/config/local.json" 2>/dev/null || true)"
case "$PORT" in ''|*[!0-9]*) PORT=18924 ;; esac
ADDRESS="${MACH_ADDRESS:-http://127.0.0.1:$PORT}"
APP_DIR="${APP_DIR:-$HERE/Mach.app}"
BUNDLE_ID="${BUNDLE_ID:-com.firstmate.mach.app}"
SCRATCH="${SCRATCH:-$HERE/.build}"
DRIVER="${DRIVER:-}"

UI="$PROGRAM/public"
if [ ! -f "$PROGRAM/bin/ctl.sh" ] || [ ! -f "$UI/favicon.svg" ]; then
    echo "error: $PROGRAM is not the workbench. Set MACH_PROGRAM to the folder that holds bin/ctl.sh and public." >&2
    exit 1
fi

FLAGS=(-c release --package-path "$HERE" --scratch-path "$SCRATCH" --product Mach)
KIND=""
if [ -n "$DRIVER" ]; then
    FLAGS+=(-Xswiftc -DDRIVER)
    KIND="    <key>LSBackgroundOnly</key><true/>"
fi

echo "==> Compiling"
swift build "${FLAGS[@]}"
BIN="$(swift build "${FLAGS[@]}" --show-bin-path)/Mach"

echo "==> Icon"
mkdir -p "$SCRATCH/icon"
if [ ! -f "$SCRATCH/icon/AppIcon.icns" ] || [ "$HERE/Scripts/make_icon.swift" -nt "$SCRATCH/icon/AppIcon.icns" ] || [ "$UI/favicon.svg" -nt "$SCRATCH/icon/AppIcon.icns" ]; then
    swift "$HERE/Scripts/make_icon.swift" "$UI/favicon.svg" "$SCRATCH/icon"
fi

echo "==> Assembling $APP_DIR"
rm -rf "$APP_DIR"
mkdir -p "$APP_DIR/Contents/MacOS" "$APP_DIR/Contents/Resources"
cp "$BIN" "$APP_DIR/Contents/MacOS/Mach"
cp "$SCRATCH/icon/AppIcon.icns" "$APP_DIR/Contents/Resources/AppIcon.icns"
if [ -d "$HERE/Motion" ]; then cp "$HERE"/Motion/* "$APP_DIR/Contents/Resources/"; fi
cp "$HERE/Guide/office.png" "$APP_DIR/Contents/Resources/"
SETTINGS="$APP_DIR/Contents/Resources/settings.json"
plutil -create xml1 "$SETTINGS"
plutil -insert address -string "$ADDRESS" "$SETTINGS"
plutil -insert program -string "$PROGRAM" "$SETTINGS"
plutil -convert json "$SETTINGS"
cat > "$APP_DIR/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleName</key><string>Mach</string>
    <key>CFBundleDisplayName</key><string>Mach</string>
    <key>CFBundleExecutable</key><string>Mach</string>
    <key>CFBundleIdentifier</key><string>$BUNDLE_ID</string>
    <key>CFBundleVersion</key><string>1</string>
    <key>CFBundleShortVersionString</key><string>1.0</string>
    <key>CFBundlePackageType</key><string>APPL</string>
    <key>CFBundleIconFile</key><string>AppIcon</string>
    <key>CFBundleDevelopmentRegion</key><string>zh_CN</string>
    <key>CFBundleLocalizations</key><array><string>zh_CN</string></array>
    <key>LSMinimumSystemVersion</key><string>14.0</string>
    <key>LSApplicationCategoryType</key><string>public.app-category.productivity</string>
    <key>NSHighResolutionCapable</key><true/>
    <key>NSPrincipalClass</key><string>NSApplication</string>
    <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
$KIND
</dict>
</plist>
PLIST
plutil -lint "$APP_DIR/Contents/Info.plist" >/dev/null
codesign --force --sign - "$APP_DIR"
codesign --verify --strict "$APP_DIR"
echo "==> Done: $APP_DIR"
