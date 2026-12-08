#!/bin/sh
# Installs dependencies, Playwright's Chromium and the `apply-runner` command.
set -eu
cd "$(dirname "$(readlink -f "$0")")"
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
mkdir -p "$HOME/.local/bin"
ln -sf "$PWD/bin/apply-runner" "$HOME/.local/bin/apply-runner"
echo "Installed: $HOME/.local/bin/apply-runner"
case ":$PATH:" in
  *":$HOME/.local/bin:"*) ;;
  *) echo "Add ~/.local/bin to PATH to run it from anywhere." ;;
esac
