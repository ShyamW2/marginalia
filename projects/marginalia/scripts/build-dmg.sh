#!/usr/bin/env bash
# Way 3 (docs/marginalia/RUNNING.md) — build a distributable .dmg for this Mac.
#
# Wraps `pnpm --filter @marginalia/electron run package:mac:<arch>`, which
# itself runs, in order: `tsc -b` (compile electron/src) -> stage.mjs (stage
# + platform-prune the server, its dependency closure and the web build for
# this exact target) -> rebuild-native.mjs (Electron-ABI rebuild of
# better-sqlite3) -> electron-builder (produce the .dmg). See
# docs/marginalia/DESKTOP.md and TASKS.md's M47 for why each step exists —
# skipping straight to electron-builder ships a DMG with the wrong native
# binaries for Electron's Node ABI.
#
# Usage:
#   scripts/build-dmg.sh          # arch autodetected from this Mac
#   scripts/build-dmg.sh arm64
#   scripts/build-dmg.sh x64

set -euo pipefail
cd "$(dirname "$0")/.."

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "error: .dmg packaging only runs on macOS." >&2
  echo "On Linux, use: pnpm --filter @marginalia/electron run package:linux:x64" >&2
  exit 1
fi

ARCH="${1:-}"
if [[ -z "$ARCH" ]]; then
  case "$(uname -m)" in
    arm64) ARCH="arm64" ;;
    x86_64) ARCH="x64" ;;
    *)
      echo "error: unrecognised architecture '$(uname -m)' — pass arm64 or x64 explicitly." >&2
      exit 1
      ;;
  esac
  echo "No architecture given — this Mac is $ARCH, building for that."
fi

if [[ "$ARCH" != "arm64" && "$ARCH" != "x64" ]]; then
  echo "error: architecture must be 'arm64' or 'x64', got '$ARCH'." >&2
  exit 1
fi

echo "Packaging Marginalia.app for macOS ($ARCH) — this rebuilds native modules from"
echo "scratch and can take a few minutes."
pnpm --filter @marginalia/electron run "package:mac:$ARCH"

DMG="$(ls -t release/*"$ARCH"*.dmg 2>/dev/null | head -1)"
if [[ -z "$DMG" ]]; then
  # x64 builds don't get an arch suffix in the filename (see electron-builder.yml) —
  # fall back to the newest .dmg in release/ if the arch-tagged glob missed.
  DMG="$(ls -t release/*.dmg 2>/dev/null | head -1)"
fi
if [[ -z "$DMG" ]]; then
  echo "error: packaging reported success but no .dmg was found in release/." >&2
  exit 1
fi

echo ""
echo "Built: $DMG"
echo ""
echo "Not signed or notarized yet (M48 — DESKTOP.md, unscheduled). Opening this exact"
echo "file on this Mac is fine: nothing quarantines a file a local build just wrote."
echo "Gatekeeper only objects once this .dmg has traveled — downloaded from a release,"
echo "AirDropped, sent over Slack — which is when macOS actually sets the quarantine"
echo "flag that triggers the \"is damaged and can't be opened\" dialog. See"
echo "docs/marginalia/RUNNING.md for the workaround until M48 ships notarization."

open -R "$DMG"
