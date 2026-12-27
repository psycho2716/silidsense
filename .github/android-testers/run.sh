#!/usr/bin/env bash
# Runs inside android-emulator-runner: install the APK and walk through the app.
# $1: folder for the screenshots
set -euo pipefail
adb wait-for-device
# a busy runner makes system apps "not respond"; their dialogs cover the app
adb shell settings put global hide_error_dialogs 1
sleep 30
for _ in $(seq 60); do
  load=$(adb shell cat /proc/loadavg | cut -d. -f1)
  [ "$load" -lt 4 ] && break
  sleep 5
done
echo "emulator load before the test: $(adb shell cat /proc/loadavg)"
# -g grants the runtime permissions (Bluetooth, location, notifications, camera) up front
adb install -r -g "$RUNNER_TEMP/app.apk"
python3 .github/android-testers/journey.py .testers "${1:-android-test-results}"
