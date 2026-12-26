/** Contract version; changes only on breaking changes (documentation.EngineContract). */
export declare const GEOMETRY_ENGINE_API_VERSION = 1;
/** package.json key whose geometryEngine entry is the manifest. */
export declare const MANIFEST_KEY = "machineblocks";
/** com.machineblocks.bml.geometry.type.GeometryEngineManifest */
export interface GeometryEngineManifest {
    id: string;
    displayName: string;
    apiVersion: number;
    compileTarget: string;
    /** CommonJS module of the host part, relative to the package root. */
    host: string;
    /** Classic script of the webview part, relative to the package root. */
    webview: string;
}
/** The manifest of an engine package.json; throws when it is missing or malformed. */
export declare function readGeometryEngineManifest(packageJson: unknown): GeometryEngineManifest;
//# sourceMappingURL=manifest.d.ts.map