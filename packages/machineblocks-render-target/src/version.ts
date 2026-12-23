import { createRequire } from "node:module";

/** Read from packages/machineblocks-render-target/package.json, one level above src/ and dist/. */
export const RENDER_TARGET_VERSION: string = (createRequire(import.meta.url)("../package.json") as { version: string }).version;

export const TARGET_NAME = "machineblocks-v3-scad";

export const BLOCK_FQN = "com.machineblocks.bml.core.Block";
export const BLOCK_PRESETS_FQN = "com.machineblocks.bml.core.BlockPresets";
export const SET_FQN = "com.machineblocks.bml.core.Set";
export const CONFIG_SET_FQN = "com.machineblocks.bml.core.ConfigSet";
export const NATIVE_BLOCK_FQN = "com.machineblocks.bml.core.NativeBlock";
export const SIZE_XYZ_FQN = "com.machineblocks.bml.type.SizeXYZ";
