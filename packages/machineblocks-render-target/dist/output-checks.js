import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { existsSync, lstatSync, realpathSync } from "node:fs";
import { OUTPUT_ESCAPES_OUT, OUTPUT_OVERWRITES_BML } from "./diagnostics.js";
/** Checks one emitted path against the output directory, which may not exist yet. */
export function checkOutputPath(outputBasePath, filePath) {
    const portable = filePath.replaceAll("\\", "/");
    if (portable.length === 0 || isAbsolute(filePath) || portable.startsWith("/") || portable.split("/").includes("..")) {
        return escapes(filePath, outputBasePath);
    }
    const base = realpathLoose(outputBasePath);
    if (base === undefined) {
        return escapes(filePath, outputBasePath);
    }
    const absolute = resolve(base, portable);
    const real = realpathLoose(absolute);
    if (!isInside(base, absolute) || real === undefined || !isInside(base, real)) {
        return escapes(filePath, base);
    }
    if (overwritesBml(absolute)) {
        return { ok: false, code: OUTPUT_OVERWRITES_BML, message: `${filePath} would overwrite a .bml file.` };
    }
    return { ok: true };
}
function escapes(filePath, base) {
    return { ok: false, code: OUTPUT_ESCAPES_OUT, message: `${filePath} is outside ${base}.` };
}
/** Real path of the nearest existing ancestor plus the missing rest. Undefined for a dangling link. */
function realpathLoose(path) {
    let existing = resolve(path);
    const rest = [];
    while (!present(existing)) {
        const parent = dirname(existing);
        if (parent === existing) {
            return undefined;
        }
        rest.unshift(basename(existing));
        existing = parent;
    }
    try {
        return join(realpathSync(existing), ...rest);
    }
    catch {
        return undefined;
    }
}
function present(path) {
    try {
        lstatSync(path);
        return true;
    }
    catch {
        return false;
    }
}
function overwritesBml(absolute) {
    if (!existsSync(absolute)) {
        return false;
    }
    if (absolute.endsWith(".bml")) {
        return true;
    }
    if (!lstatSync(absolute).isSymbolicLink()) {
        return false;
    }
    return realpathSync(absolute).endsWith(".bml");
}
function isInside(root, candidate) {
    const fromRoot = relative(root, candidate);
    return fromRoot === "" || (!fromRoot.startsWith("..") && !isAbsolute(fromRoot));
}
//# sourceMappingURL=output-checks.js.map