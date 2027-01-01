#!/bin/sh
# Lanceur 1-clic Finder macOS — Antigravity Secours Hors-Ligne (Apple Silicon M1-M4 & Intel)
DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
cd "$DIR"

if command -v xattr >/dev/null 2>&1; then
    xattr -dr com.apple.quarantine "$DIR" 2>/dev/null || true
fi
chmod +x "./Antigravity Secours.app/Contents/MacOS/AntigravitySecours" 2>/dev/null || true

exec sh "./Antigravity Secours.app/Contents/MacOS/AntigravitySecours"
