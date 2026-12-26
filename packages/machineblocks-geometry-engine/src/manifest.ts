/** Contract version; changes only on breaking changes (documentation.EngineContract). */
export const GEOMETRY_ENGINE_API_VERSION = 1;

/** package.json key whose geometryEngine entry is the manifest. */
export const MANIFEST_KEY = "machineblocks";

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

const TEXT_FIELDS = ["id", "displayName", "compileTarget", "host", "webview"] as const;

/** The manifest of an engine package.json; throws when it is missing or malformed. */
export function readGeometryEngineManifest(packageJson: unknown): GeometryEngineManifest {
  const name = (packageJson as { name?: unknown } | undefined)?.name;
  const subject = typeof name === "string" ? name : "The package";
  const entry = (packageJson as Record<string, { geometryEngine?: unknown } | undefined> | undefined)?.[MANIFEST_KEY]
    ?.geometryEngine;
  if (!entry || typeof entry !== "object") {
    throw new Error(`${subject} declares no ${MANIFEST_KEY}.geometryEngine.`);
  }
  const fields = entry as Record<string, unknown>;
  for (const field of TEXT_FIELDS) {
    if (typeof fields[field] !== "string" || fields[field] === "") {
      throw new Error(`${subject}: ${MANIFEST_KEY}.geometryEngine.${field} must be a non-empty string.`);
    }
  }
  if (!Number.isInteger(fields.apiVersion)) {
    throw new Error(`${subject}: ${MANIFEST_KEY}.geometryEngine.apiVersion must be an integer.`);
  }
  return {
    id: fields.id as string,
    displayName: fields.displayName as string,
    apiVersion: fields.apiVersion as number,
    compileTarget: fields.compileTarget as string,
    host: fields.host as string,
    webview: fields.webview as string,
  };
}
