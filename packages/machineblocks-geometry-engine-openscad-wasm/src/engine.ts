import type { CollectedScad } from "@machineblocks/scad-renderer";
import type { BindingPlan } from "@machineblocks/scad-render-target/customizer";

/** com.machineblocks.bml.geometry.openscad.OpenScadWasmEngine engineId */
export const ENGINE_ID = "openscad-wasm";

/** com.machineblocks.bml.geometry.openscad.OpenScadRuntime scriptPath and wasmPath */
export const RUNTIME_SCRIPT = "runtime/openscad.js";
export const RUNTIME_WASM = "runtime/openscad.wasm";

/** Payload of prepareModel and preparePresets; opaque to hosts. */
export interface OpenScadPayload {
  collected: CollectedScad;
  bindingPlan?: BindingPlan;
  /** OpenSCAD Customizer parameter file of a preset catalog. */
  presetFile?: string;
}
