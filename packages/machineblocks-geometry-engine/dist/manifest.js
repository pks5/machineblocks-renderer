/** Contract version; changes only on breaking changes (documentation.EngineContract). */
export const GEOMETRY_ENGINE_API_VERSION = 1;
/** package.json key whose geometryEngine entry is the manifest. */
export const MANIFEST_KEY = "machineblocks";
const TEXT_FIELDS = ["id", "displayName", "compileTarget", "host", "webview"];
/** The manifest of an engine package.json; throws when it is missing or malformed. */
export function readGeometryEngineManifest(packageJson) {
    const name = packageJson?.name;
    const subject = typeof name === "string" ? name : "The package";
    const entry = packageJson?.[MANIFEST_KEY]
        ?.geometryEngine;
    if (!entry || typeof entry !== "object") {
        throw new Error(`${subject} declares no ${MANIFEST_KEY}.geometryEngine.`);
    }
    const fields = entry;
    for (const field of TEXT_FIELDS) {
        if (typeof fields[field] !== "string" || fields[field] === "") {
            throw new Error(`${subject}: ${MANIFEST_KEY}.geometryEngine.${field} must be a non-empty string.`);
        }
    }
    if (!Number.isInteger(fields.apiVersion)) {
        throw new Error(`${subject}: ${MANIFEST_KEY}.geometryEngine.apiVersion must be an integer.`);
    }
    return {
        id: fields.id,
        displayName: fields.displayName,
        apiVersion: fields.apiVersion,
        compileTarget: fields.compileTarget,
        host: fields.host,
        webview: fields.webview,
    };
}
//# sourceMappingURL=manifest.js.map