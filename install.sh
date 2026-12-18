#!/bin/sh
# Installs dependencies, Playwright's Chromium and the `kirim` command.
set -eu
cd "$(dirname "$(readlink -f "$0")")"
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
mkdir -p "$HOME/.local/bin"
ln -sf "$PWD/bin/kirim" "$HOME/.local/bin/kirim"
echo "Installed: $HOME/.local/bin/kirim"
case ":$PATH:" in
  *":$HOME/.local/bin:"*) ;;
  *) echo "Add ~/.local/bin to PATH to run it from anywhere." ;;
esac
