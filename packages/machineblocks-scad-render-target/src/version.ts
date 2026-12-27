import { createRequire } from "node:module";

/** Read from packages/machineblocks-scad-render-target/package.json, one level above src/ and dist/. */
export const RENDER_TARGET_VERSION: string = (createRequire(import.meta.url)("../package.json") as { version: string }).version;

export const TARGET_NAME = "machineblocks-v3-scad";

export {
  BLOCK_FQN,
  BLOCK_PRESETS_FQN,
  CONFIG_SET_FQN,
  NATIVE_BLOCK_FQN,
  SET_FQN,
  SIZE_XYZ_FQN,
} from "@machineblocks/render";
