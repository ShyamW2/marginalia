#!/usr/bin/env bash
# Way 2 (docs/marginalia/RUNNING.md) — the desktop dev shell: the same
# server, opened in an Electron window instead of a browser tab.
#
# Runs `pnpm electron`, which builds shared/server/web/electron (a real,
# non-watching build — there is no HMR here, unlike Way 1) and then forks
# the server inside Electron's own bundled Node runtime
# (`electron/src/serverProcess.ts`'s `utilityProcess.fork`), independent of
# whatever Node is on this shell's PATH. A code change needs this script
# re-run to pick it up; it does not watch.

set -euo pipefail
cd "$(dirname "$0")/.."

echo "Building Marginalia and launching the Electron dev shell..."
exec pnpm electron
