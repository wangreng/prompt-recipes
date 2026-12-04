#!/usr/bin/env bash
# Rebuild this whole site from the YAML specs. Needs Node.js >= 20 and handdrawn-map-kit in ./kit
# (or KIT=/path/to/handdrawn-map-kit). No other tools.
set -euo pipefail
cd "$(dirname "$0")"
node tools/build.mjs
