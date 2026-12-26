#!/bin/zsh
# Double-click to open the local gallery. Starting observation costs no quota.
set -eu
cd -- "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
if ! command -v npm >/dev/null || [[ ! -x node_modules/.bin/vite || ! -x .venv/bin/python ]]; then
  print "This checkout needs the local dependencies described in README.md."
  exit 1
fi
exec npm run day:launch
