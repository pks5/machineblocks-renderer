import type { Diagnostic, SourceLocation } from "@blockml/bom";
import type { RenderOutput } from "@blockml/compiler";

const EMPTY_SOURCE: SourceLocation = { file: "", line: 1, column: 1 };

export const NO_TARGET = "BML_NO_TARGET";
export const SETTINGS_FORMAT_UNSUPPORTED = "BML_SETTINGS_FORMAT_UNSUPPORTED";
export const MB_LIB_PATH_MISSING = "BML_MB_LIB_PATH_MISSING";
export const MB_LIB_PATH_MESSAGE =
  "mbLibPath is not set and @machineblocks/scad-library is not installed. Install it, or set blockml.targets[\"machineblocks-v3-scad\"].mbLibPath in package.json.";
export const RENDER_DOCUMENT_NOT_FOUND = "BML_RENDER_DOCUMENT_NOT_FOUND";
export const LEAF_VALUE_UNSUPPORTED = "BML_LEAF_VALUE_UNSUPPORTED";
export const FUNCTION_NO_RUNTIME = "BML_FUNCTION_NO_RUNTIME_IMPL";
export const EMPTY_BLOCK = "MB_EMPTY_BLOCK";
export const DIRECTIVE_DEFERRED = "BML_DIRECTIVE_DEFERRED";
export const SET_PART_INCOMPLETE = "BML_SET_PART_INCOMPLETE";
export const PRESET_CYCLE = "BML_PRESET_CYCLE";
export const PRESET_TARGET_OPEN = "BML_PRESET_TARGET_OPEN";
export const TARGET_COLLISION = "MB_TARGET_COLLISION";
export const OUTPUT_ESCAPES_OUT = "MB_OUTPUT_ESCAPES_OUT";
export const OUTPUT_OVERWRITES_BML = "MB_OUTPUT_OVERWRITES_BML";
export const SELECTOR_EMPTY = "MB_SELECTOR_EMPTY";
export const CONFIG_SET_UNEXPECTED = "MB_CONFIG_SET_UNEXPECTED";
export const CONFIG_SET_UNKNOWN = "MB_CONFIG_SET_UNKNOWN";
export const CONFIG_SET_MISSING = "MB_CONFIG_SET_MISSING";
export const CONFIG_PROFILE_INCOMPLETE = "MB_CONFIG_PROFILE_INCOMPLETE";
export const CUSTOMIZER_RULE_INVALID = "MB_CUSTOMIZER_RULE_INVALID";
export const PROPERTY_CYCLE = "MB_PROPERTY_CYCLE";
export const CHILD_TYPE_UNSUPPORTED = "MB_CHILD_TYPE_UNSUPPORTED";
export const IMPLEMENTATION_UNSUPPORTED = "MB_IMPLEMENTATION_UNSUPPORTED";
export const BINDINGS_UNSUPPORTED = "MB_BINDINGS_UNSUPPORTED";

export function errorOutput(
  code: string,
  message: string,
  source: SourceLocation = EMPTY_SOURCE,
): RenderOutput {
  const diagnostic: Diagnostic = {
    severity: "error",
    code,
    message,
    source,
  };
  return { files: [], diagnostics: [diagnostic] };
}
