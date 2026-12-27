const EMPTY_SOURCE = { file: "", line: 1, column: 1 };
export const NO_TARGET = "BML_NO_TARGET";
export const RENDER_DOCUMENT_NOT_FOUND = "BML_RENDER_DOCUMENT_NOT_FOUND";
export const PRESET_TARGET_OPEN = "BML_PRESET_TARGET_OPEN";
export const TARGET_COLLISION = "MB_TARGET_COLLISION";
export const OUTPUT_ESCAPES_OUT = "MB_OUTPUT_ESCAPES_OUT";
export const OUTPUT_OVERWRITES_BML = "MB_OUTPUT_OVERWRITES_BML";
export const SELECTOR_EMPTY = "MB_SELECTOR_EMPTY";
export const CONFIG_SET_UNEXPECTED = "MB_CONFIG_SET_UNEXPECTED";
export const CONFIG_SET_UNKNOWN = "MB_CONFIG_SET_UNKNOWN";
export const CONFIG_SET_MISSING = "MB_CONFIG_SET_MISSING";
export function errorOutput(code, message, source = EMPTY_SOURCE) {
    const diagnostic = {
        severity: "error",
        code,
        message,
        source,
    };
    return { files: [], diagnostics: [diagnostic] };
}
//# sourceMappingURL=diagnostics.js.map