#!/usr/bin/env bash
# Install the APK on the connected phone or emulator, open it, start a game, press Back, and look for crashes and page errors.
#   python3 tools/build_android.py && bash tests/android_device.sh
set -euo pipefail
cd "$(dirname "$0")/.."
app=io.github.ltd2005.cachelan
# a software-drawn emulator can stall: no single step may hang the whole run
adb() { timeout 90 "$(type -P adb)" "$@"; }
step() { echo "$(date +%T) $*"; }
fail() { echo "FAIL $1"; adb logcat -d -s CacheLan AndroidRuntime chromium | tail -60; exit 1; }
step install
adb install -r build/cache-lan.apk
adb logcat -c
step open
adb shell am start -n "$app/.MainActivity"
for _ in $(seq 60); do adb logcat -d -s CacheLan | grep -q 'page ready' && break; sleep 1; done
adb logcat -d -s CacheLan | grep -q 'page ready' || fail 'the page never loaded'
echo 'PASS the page loaded from the APK'
sleep 10
adb exec-out screencap -p > build/device-title.png
step "start a game"
# the title screen's first button is the start button
adb shell input keyevent KEYCODE_ENTER
sleep 15
adb exec-out screencap -p > build/device-game.png
step "press Back"
adb shell input keyevent KEYCODE_BACK
sleep 3
adb exec-out screencap -p > build/device-back.png
adb shell pidof "$app" > /dev/null || fail 'the app is gone'
adb logcat -d -s AndroidRuntime | grep -q "$app" && fail 'the app crashed'
adb logcat -d -s CacheLan:E | grep -q ' E CacheLan' && fail 'the page reported an error'
echo 'PASS no crash, no page error'
