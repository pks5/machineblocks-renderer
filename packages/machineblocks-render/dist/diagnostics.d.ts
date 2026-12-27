import type { SourceLocation } from "@blockml/bom";
import type { RenderOutput } from "@blockml/compiler";
export declare const NO_TARGET = "BML_NO_TARGET";
export declare const RENDER_DOCUMENT_NOT_FOUND = "BML_RENDER_DOCUMENT_NOT_FOUND";
export declare const PRESET_TARGET_OPEN = "BML_PRESET_TARGET_OPEN";
export declare const TARGET_COLLISION = "MB_TARGET_COLLISION";
export declare const OUTPUT_ESCAPES_OUT = "MB_OUTPUT_ESCAPES_OUT";
export declare const OUTPUT_OVERWRITES_BML = "MB_OUTPUT_OVERWRITES_BML";
export declare const SELECTOR_EMPTY = "MB_SELECTOR_EMPTY";
export declare const CONFIG_SET_UNEXPECTED = "MB_CONFIG_SET_UNEXPECTED";
export declare const CONFIG_SET_UNKNOWN = "MB_CONFIG_SET_UNKNOWN";
export declare const CONFIG_SET_MISSING = "MB_CONFIG_SET_MISSING";
export declare function errorOutput(code: string, message: string, source?: SourceLocation): RenderOutput;
//# sourceMappingURL=diagnostics.d.ts.map