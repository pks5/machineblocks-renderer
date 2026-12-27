#!/usr/bin/env bash
# Publish the workspace packages to npm in dependency order.
# Prerequisites: npm login, versions already bumped.
# @machineblocks/scad-library is published from its own repository (machineblocks).
# scad-render-target and cli need it on npm, so publish it first.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PACKAGES=(
  "@machineblocks/core"
  "@machineblocks/render"
  "@machineblocks/scad-render-target"
  "@machineblocks/geometry-engine"
  "@machineblocks/cli"
  "@machineblocks/geometry-engine-openscad-wasm"
)

echo "Building all packages..."
npm run build

for pkg in "${PACKAGES[@]}"; do
  echo "Publishing ${pkg}..."
  npm publish -w "$pkg" --access public
done

echo "Done. Published ${#PACKAGES[@]} packages."
