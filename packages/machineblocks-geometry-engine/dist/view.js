/** Global the host page defines before it loads an engine's webview script. */
export const ENGINE_REGISTRY_GLOBAL = "machineblocksGeometryEngines";
/** Called once by an engine's webview script. */
export function registerGeometryEngine(id, factory) {
    const registry = globalThis[ENGINE_REGISTRY_GLOBAL];
    if (typeof registry?.register !== "function") {
        throw new Error(`The geometry engine ${id} must be loaded by a host page that defines ${ENGINE_REGISTRY_GLOBAL}.`);
    }
    registry.register(id, factory);
}
/** A failed render; diagnostics carry real file paths. */
export class GeometryEngineError extends Error {
    diagnostics;
    constructor(message, diagnostics = []) {
        super(message);
        this.diagnostics = diagnostics;
        this.name = "GeometryEngineError";
    }
}
export function isAbortError(error) {
    return error?.name === "AbortError";
}
//# sourceMappingURL=view.js.map