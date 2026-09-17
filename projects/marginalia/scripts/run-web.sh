#!/usr/bin/env bash
# Way 1 (docs/marginalia/RUNNING.md) — the web app: dev server + browser.
#
# Runs `pnpm dev`: the API server (tsx, watches for changes) and the Vite
# dev server (HMR), concurrently. Open the URL Vite prints — normally
# http://localhost:5173 — not the API's own port.

set -euo pipefail
cd "$(dirname "$0")/.."

echo "Starting Marginalia (web) — open the http://localhost:5173 URL Vite prints below."
exec pnpm dev
# exec replaces this script's shell with pnpm, so Ctrl+C stops the actual
# dev processes directly instead of leaving them behind a dead wrapper.
