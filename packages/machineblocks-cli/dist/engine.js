import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { MANIFEST_KEY, readGeometryEngineManifest } from "@machineblocks/geometry-engine";
import { TARGET_NAME } from "@machineblocks/scad-render-target";
import { CLI_USAGE, cliError, errorMessage, packageJsonOf } from "./report.js";
/** Reference engine. Its target ships with this host, so a compile does not need the engine package. */
const REFERENCE_ENGINE = { id: "openscad-wasm", compileTarget: TARGET_NAME };
/** com.machineblocks.bml.cli.documentation.EngineSelection. Throws when package.json is not valid JSON. */
export function selectEngine(requested, rootDir) {
    if (typeof requested === "object") {
        return { ok: true, engine: requested };
    }
    const project = readPackageJson(packageJsonOf(rootDir)) ?? {};
    const configured = requested === undefined ? project[MANIFEST_KEY]?.engine : undefined;
    const file = configured === undefined ? rootDir : packageJsonOf(rootDir);
    const fail = (message) => ({ ok: false, diagnostic: cliError(CLI_USAGE, message, file) });
    const id = requested ?? configured ?? REFERENCE_ENGINE.id;
    if (typeof id !== "string" || id.trim() === "") {
        return fail(`${MANIFEST_KEY}.engine in package.json must be the id of a geometry engine.`);
    }
    const installed = installedEngines(project, rootDir);
    const packageJson = installed.get(id);
    if (packageJson) {
        try {
            return { ok: true, engine: readGeometryEngineManifest(packageJson) };
        }
        catch (error) {
            return fail(errorMessage(error));
        }
    }
    if (id === REFERENCE_ENGINE.id) {
        return { ok: true, engine: REFERENCE_ENGINE };
    }
    const known = [...new Set([REFERENCE_ENGINE.id, ...installed.keys()])].join(", ");
    return fail(`Unknown geometry engine: ${id}. Known engines: ${known}. An engine package must be a dependency of the project.`);
}
/** package.json of every engine package the project lists, by engine id. */
function installedEngines(project, rootDir) {
    const engines = new Map();
    const names = Object.keys({ ...project.dependencies, ...project.devDependencies, ...project.optionalDependencies });
    for (const name of names) {
        const packageJson = installedPackageJson(name, rootDir);
        const id = packageJson?.[MANIFEST_KEY]?.geometryEngine?.id;
        if (packageJson && typeof id === "string" && !engines.has(id)) {
            engines.set(id, packageJson);
        }
    }
    return engines;
}
/** Looks through node_modules upwards; packages need not export their package.json. */
function installedPackageJson(name, rootDir) {
    for (let dir = rootDir;; dir = dirname(dir)) {
        const found = readPackageJson(join(dir, "node_modules", name, "package.json"));
        if (found || dirname(dir) === dir) {
            return found;
        }
    }
}
function readPackageJson(path) {
    return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : undefined;
}
//# sourceMappingURL=engine.js.map