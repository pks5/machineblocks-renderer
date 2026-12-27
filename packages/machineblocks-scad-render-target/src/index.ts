import { BlockRenderEngine } from "@blockml/block-render-engine";
import { MachineBlocksScadRenderTarget } from "./machineblocks-scad-render-target.js";

export { MachineBlocksScadRenderTarget } from "./machineblocks-scad-render-target.js";
export type { MachineBlocksTargetOptions } from "./options.js";
export { artifactExtension } from "./composition.js";
export { plannedOutputPath } from "./preset-target.js";
export { needsConfigSet, requireConfigSet, resolveConfigSet } from "./config-set.js";
export { isConfigSet, isRenderBlock } from "@machineblocks/render";
export {
  jsonOutputPath,
  GENERATED_LOCAL_PREFIX,
  generatedLocal,
  HIDDEN_CUSTOMIZER_PREFIX,
  hiddenCustomizer,
  moduleNameForManifestation,
  pathForManifestation,
  scadModuleName,
  scadOutputPath,
} from "./naming.js";
export { checkOutputPath } from "@machineblocks/render";
export { DEFAULT_OUTPUT_DIR } from "./project.js";
export {
  OUTPUT_ESCAPES_OUT,
  OUTPUT_OVERWRITES_BML,
  CONFIG_PROFILE_INCOMPLETE,
  CUSTOMIZER_RULE_INVALID,
  CONFIG_SET_MISSING,
  CONFIG_SET_UNEXPECTED,
  CONFIG_SET_UNKNOWN,
  BINDINGS_UNSUPPORTED,
  SELECTOR_EMPTY,
  TARGET_COLLISION,
} from "./diagnostics.js";
export { serializeLiteral } from "./serialize.js";
export { customizerBindings } from "./bindings.js";
export type { CustomizerBindingsOptions, CustomizerBindingsResult } from "./bindings.js";
export * from "./customizer.js";
export { RENDER_TARGET_VERSION, TARGET_NAME } from "./version.js";

/** blockml.target entry: BlockML target discovery calls this with no arguments. */
export default (): MachineBlocksScadRenderTarget => new MachineBlocksScadRenderTarget(new BlockRenderEngine());
