#!/usr/bin/env bash
# Publish the workspace packages to npm in dependency order.
# Prerequisites: npm login, versions already bumped.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PACKAGES=(
  "@machineblocks/core"
  "@machineblocks/render-target"
  "@machineblocks/cli"
  "@machineblocks/geometry-engine"
  "@machineblocks/geometry-engine-openscad-wasm"
)

echo "Building all packages..."
npm run build

for pkg in "${PACKAGES[@]}"; do
  echo "Publishing ${pkg}..."
  npm publish -w "$pkg" --access public
done

echo "Done. Published ${#PACKAGES[@]} packages."
