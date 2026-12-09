#!/bin/sh
# M50 spike: build for an iPad *simulator*, launch it with the probes on autorun, and print
# every SPIKE_RESULT line. This checks that the shell works. It answers none of the gate's
# questions, because a simulator's storage, memory and GPU are the Mac's.
#
#   npm run sim                     (default: durability,bench,render)
#   AUTORUN=bench npm run sim
#   KEEP=1 npm run sim              (leave the app open afterwards, to look at it)
set -eu
cd "$(dirname "$0")/.."
# A simulator UDID (`xcrun simctl list devices`). Never a real device: this script is simulator-only.
SIM="${SIM:-FE951D58-2315-443F-8E8F-03527F9D49A1}"  # iPad Air 11-inch (M4), iOS 26.5
AUTORUN="${AUTORUN:-durability,bench,render}"
BUNDLE=dev.marginalia.spike.i1
DERIVED="$PWD/ios/DerivedData"

npm run sync >/dev/null
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -destination "platform=iOS Simulator,id=$SIM" -derivedDataPath "$DERIVED" build -quiet
APP=$(find "$DERIVED/Build/Products/Debug-iphonesimulator" -maxdepth 1 -name "*.app" | head -1)

xcrun simctl boot "$SIM" 2>/dev/null || true
xcrun simctl install "$SIM" "$APP"
xcrun simctl terminate "$SIM" "$BUNDLE" 2>/dev/null || true
LOG="$(mktemp -t spike-sim).log"
SIMCTL_CHILD_SPIKE_AUTORUN="$AUTORUN" xcrun simctl launch --console-pty --terminate-running-process "$SIM" "$BUNDLE" >"$LOG" 2>&1 &
PID=$!
for _ in $(seq 1 180); do
  grep -q "SPIKE_AUTORUN_DONE" "$LOG" 2>/dev/null && break
  sleep 1
done
[ "${KEEP:-0}" = 1 ] || kill "$PID" 2>/dev/null || true
grep -E "SPIKE_RESULT|SPIKE_AUTORUN_DONE|ERROR|error" "$LOG" | sed 's/^.*SPIKE_RESULT /RESULT /' || true
echo "full log: $LOG"
