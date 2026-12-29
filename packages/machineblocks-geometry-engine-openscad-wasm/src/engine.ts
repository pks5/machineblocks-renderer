import type { CollectedScad } from "@machineblocks/scad-renderer";
import type { BindingPlan } from "@machineblocks/scad-render-target/customizer";

/** com.machineblocks.bml.geometry.openscad.OpenScadWasmEngine engineId */
export const ENGINE_ID = "openscad-wasm";

/** com.machineblocks.bml.geometry.openscad.OpenScadRuntime scriptPath and wasmPath */
export const RUNTIME_SCRIPT = "runtime/openscad.js";
export const RUNTIME_WASM = "runtime/openscad.wasm";

/** com.machineblocks.bml.geometry.openscad.Fonts */
export const FONTS_DIRECTORY = "fonts";
export const FONTS_CONFIG = "fonts/fonts.conf";
export const VIRTUAL_FONTS_DIRECTORY = "/fonts";
export const FALLBACK_FONT_FAMILY = "Liberation Sans";
export const SHIPPED_FONT_FILES = [
  "fonts/LiberationSans-Regular.ttf",
  "fonts/LiberationSans-Bold.ttf",
  "fonts/LiberationSans-Italic.ttf",
  "fonts/LiberationSans-BoldItalic.ttf",
] as const;

/** A system font collected at prepare time for the WASM virtual filesystem. */
export interface OpenScadFontFile {
  path: string;
  content: Uint8Array;
}

/** Payload of prepareModel and preparePresets; opaque to hosts. */
export interface OpenScadPayload {
  collected: CollectedScad;
  bindingPlan?: BindingPlan;
  /** OpenSCAD Customizer parameter file of a preset catalog. */
  presetFile?: string;
  /** Installed fonts that match names this prepare can request. */
  fonts?: OpenScadFontFile[];
}
