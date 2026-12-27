import { existsSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { appendReportDiagnostics, bootstrapProjectTypeRegistry, bootstrapTargets, compileProject, getTargetCliHints, loadConfig, registerTargetFactory, resetBootstrapTargets, writeOutputFiles, } from "@blockml/cli";
import { getTarget } from "@blockml/compiler";
import { packageSrcDir, packageTargetOverrides, rootFqnByFilePath, scanTypes } from "@blockml/framework";
import { CONFIG_SET_UNEXPECTED, SELECTOR_EMPTY, TARGET_COLLISION, isConfigSet, isRenderBlock, } from "@machineblocks/render";
import createRenderTarget, { DEFAULT_OUTPUT_DIR, TARGET_NAME, customizerBindings, plannedOutputPath, } from "@machineblocks/scad-render-target";
import { selectEngine } from "./engine.js";
import { CLI_FILE_NOT_FOUND, CLI_INTERNAL_ERROR, CLI_TARGET_BOOTSTRAP, CLI_UNKNOWN_TARGET, CLI_USAGE, cliError, errorMessage, packageJsonOf, stoppedCompile, targetError, uniqueDiagnostics, } from "./report.js";
let lastRun = Promise.resolve();
/**
 * Compile the selected blocks with the target of the selected geometry engine and return one
 * CompileReport. Never throws; every failure is a diagnostic. Calls run one after another:
 * BlockML holds the registered targets and their options per process.
 */
export function compile(options) {
    const run = lastRun.then(() => compileNow(options));
    lastRun = run;
    return run;
}
async function compileNow(options) {
    const rootDir = resolve(options.rootDir);
    try {
        return await compileSelection(options, rootDir);
    }
    catch (error) {
        return stoppedCompile(rootDir, undefined, [cliError(CLI_INTERNAL_ERROR, errorMessage(error), rootDir)]);
    }
}
async function compileSelection(options, rootDir) {
    if ((options.selector === undefined) === (options.file === undefined)) {
        return stoppedCompile(rootDir, undefined, [
            cliError(CLI_USAGE, "compile requires exactly one of selector and file.", rootDir),
        ]);
    }
    let config;
    let overrides;
    let engine;
    try {
        config = loadConfig(rootDir);
        const selected = selectEngine(options.engine, rootDir);
        if (!selected.ok) {
            return stoppedCompile(rootDir, undefined, [selected.diagnostic]);
        }
        engine = selected.engine;
        overrides = packageTargetOverrides(rootDir)[engine.compileTarget] ?? {};
    }
    catch (error) {
        return stoppedCompile(rootDir, undefined, [cliError(CLI_INTERNAL_ERROR, errorMessage(error), packageJsonOf(rootDir))]);
    }
    const target = engine.compileTarget;
    // Output planning and binding plans come from @machineblocks/scad-render-target and describe its files only.
    const scad = target === TARGET_NAME;
    const missing = await registerTarget(engine, rootDir);
    if (missing) {
        return stoppedCompile(rootDir, undefined, [missing], target);
    }
    const outDir = options.out ?? configuredOutputDir(overrides) ?? (scad ? DEFAULT_OUTPUT_DIR : getTargetCliHints(target)?.outputDir);
    if (outDir === undefined) {
        const message = `Target ${target} of geometry engine ${engine.id} has no output directory. Set --out or blockml.targets["${target}"].outputDir.`;
        return stoppedCompile(rootDir, undefined, [cliError(CLI_USAGE, message, rootDir)], target);
    }
    const outputBasePath = resolve(rootDir, outDir);
    const bootstrap = bootstrapProjectTypeRegistry({ config, rootDir });
    if (bootstrap.diagnostics.some((diagnostic) => diagnostic.severity === "error")) {
        const stopped = stoppedCompile(rootDir, outputBasePath, [], target);
        return appendReportDiagnostics(stopped, bootstrap.diagnostics.map((diagnostic) => ({ ...diagnostic, origin: diagnostic.origin ?? "bootstrap" })));
    }
    const selection = options.file !== undefined
        ? selectFile(options.file, rootDir, bootstrap.registry)
        : selectTypes(options.selector ?? "", rootDir, bootstrap.registry);
    if (!selection.ok) {
        return stoppedCompile(rootDir, outputBasePath, selection.diagnostics, target);
    }
    const planning = planOutputs(selection.documents, bootstrap.registry, options.configSet !== undefined, scad);
    if (planning.length > 0) {
        return stoppedCompile(rootDir, outputBasePath, planning, target);
    }
    const runs = [];
    const queue = [...selection.documents];
    const queued = new Set(queue.map((document) => document.fqn));
    for (const document of queue) {
        // compileProject runs synchronously; yield so a host such as an editor stays responsive between documents.
        await new Promise((done) => setImmediate(done));
        const report = await compileProject({
            rootDir,
            target,
            file: document.filePath,
            outDir,
            write: false,
            ...(options.configSet !== undefined ? { targetOptions: { configSet: options.configSet } } : {}),
        });
        runs.push({ document, report });
        for (const used of usedLibraryDefinitions(report, outputBasePath, packageSrcDir(rootDir), bootstrap.registry)) {
            if (!queued.has(used.fqn)) {
                queued.add(used.fqn);
                queue.push(used);
            }
        }
    }
    const merged = appendReportDiagnostics({
        success: runs.every((run) => run.report.success),
        target,
        rootDir,
        outDir: outputBasePath,
        written: false,
        diagnostics: uniqueDiagnostics(runs.flatMap((run) => run.report.diagnostics)),
        files: runs.flatMap((run) => run.report.files),
    }, returnedCollisions(runs));
    const customizer = merged.success && scad
        ? customizerPlans(selection.documents, bootstrap.registry, options.configSet ?? configuredConfigSet(overrides))
        : undefined;
    if (options.write !== true) {
        return withCustomizer(merged, customizer);
    }
    if (!merged.success) {
        return { ...merged, files: merged.files.map(withoutContent) };
    }
    try {
        const written = writeOutputFiles(renderOutputOf(merged.files), outDir, rootDir, { cleanOutDir: false });
        return withCustomizer({ ...merged, written: true, files: written.files }, customizer);
    }
    catch (error) {
        return appendReportDiagnostics({ ...merged, files: merged.files.map(withoutContent) }, [
            cliError(CLI_INTERNAL_ERROR, `Writing the output failed: ${errorMessage(error)}`, outputBasePath),
        ]);
    }
}
/**
 * Makes the engine's target available to compileProject. The SCAD target comes from this host's own
 * dependency; any other target comes from BlockML's discovery in the project's dependencies.
 */
async function registerTarget({ id, compileTarget }, rootDir) {
    resetBootstrapTargets();
    if (compileTarget === TARGET_NAME) {
        registerTargetFactory(TARGET_NAME, createRenderTarget);
        return undefined;
    }
    try {
        await bootstrapTargets(rootDir);
    }
    catch (error) {
        return cliError(CLI_TARGET_BOOTSTRAP, errorMessage(error), rootDir);
    }
    return getTarget(compileTarget)
        ? undefined
        : cliError(CLI_UNKNOWN_TARGET, `Geometry engine ${id} needs compile target ${compileTarget}, but no dependency of the project provides it.`, packageJsonOf(rootDir));
}
/**
 * Definitions of other packages whose generated files the report's files use. Packages ship no
 * generated SCAD, so these files are compiled with the selection. The target writes every
 * definition at its FQN path under the output directory.
 */
function usedLibraryDefinitions(report, outputBasePath, sourceDir, registry) {
    const used = [];
    for (const file of report.files) {
        if (!file.absolutePath.endsWith(".scad")) {
            continue;
        }
        for (const match of (file.content ?? "").matchAll(/^use <([^<>]+)\.scad>;$/gm)) {
            const path = relative(outputBasePath, resolve(dirname(file.absolutePath), match[1] ?? ""));
            if (isOutside(path)) {
                continue;
            }
            const definition = renderable(path.split(sep).join("."), registry);
            if (definition && isOutside(relative(sourceDir, definition.filePath))) {
                used.push(definition);
            }
        }
    }
    return used;
}
function isOutside(path) {
    return path === ".." || path.startsWith(`..${sep}`) || isAbsolute(path);
}
/** Plans of the block-path documents. The target run has no channel for them, so they are built again. */
function customizerPlans(documents, registry, configSet) {
    const plans = {};
    for (const document of documents) {
        const output = plannedOutputPath(document.block, registry);
        if (!output.ok) {
            continue;
        }
        const result = customizerBindings(document.block, registry, {
            sourceFilePath: document.filePath,
            ...(configSet !== undefined ? { configSet } : {}),
        });
        if (result.ok) {
            plans[output.path] = result.plan;
        }
    }
    return Object.keys(plans).length > 0 ? plans : undefined;
}
function withCustomizer(report, customizer) {
    return customizer ? { ...report, customizer } : report;
}
function selectTypes(selector, rootDir, registry) {
    const scan = scanTypes([selector], registry);
    if (!scan.ok) {
        return { ok: false, diagnostics: [cliError(CLI_USAGE, scan.message, rootDir)] };
    }
    const documents = scan.hits.flatMap((fqn) => {
        const document = renderable(fqn, registry);
        return document ? [document] : [];
    });
    if (documents.length === 0) {
        return {
            ok: false,
            diagnostics: [targetError(SELECTOR_EMPTY, `No block matches selector ${selector}.`, rootDir)],
        };
    }
    return { ok: true, documents };
}
function selectFile(file, rootDir, registry) {
    const filePath = resolve(rootDir, file);
    if (!existsSync(filePath)) {
        return { ok: false, diagnostics: [cliError(CLI_FILE_NOT_FOUND, `File not found: ${file}`, filePath)] };
    }
    const fqn = rootFqnOf(filePath, registry);
    if (fqn === undefined) {
        return {
            ok: false,
            diagnostics: [targetError(SELECTOR_EMPTY, `${file} is not a definition of this project.`, filePath)],
        };
    }
    const document = renderable(fqn, registry);
    if (!document) {
        return {
            ok: false,
            diagnostics: [targetError(SELECTOR_EMPTY, `${fqn} in ${file} is neither a Block nor a Set.`, filePath)],
        };
    }
    return { ok: true, documents: [document] };
}
function rootFqnOf(filePath, registry) {
    const byPath = rootFqnByFilePath(registry);
    const direct = byPath.get(filePath);
    if (direct !== undefined) {
        return direct;
    }
    const real = realpathSync(filePath);
    for (const [path, fqn] of byPath) {
        if (existsSync(path) && realpathSync(path) === real) {
            return fqn;
        }
    }
    return undefined;
}
function renderable(fqn, registry) {
    const document = registry.get(fqn);
    const filePath = document?.source.filePath;
    if (!document || !filePath || !isRenderBlock(document.block, registry)) {
        return undefined;
    }
    return { fqn, block: document.block, filePath };
}
/** Output path checks before any compile; an empty result means every block may compile. */
function planOutputs(documents, registry, configSetGiven, scad) {
    const diagnostics = [];
    const owners = new Map();
    for (const document of scad ? documents : []) {
        const output = plannedOutputPath(document.block, registry);
        if (!output.ok) {
            diagnostics.push(targetError(output.code, output.message, document.filePath));
            continue;
        }
        const owner = owners.get(output.path);
        if (owner) {
            diagnostics.push(...collision(output.path, owner, document));
            continue;
        }
        owners.set(output.path, document);
    }
    if (configSetGiven) {
        for (const document of documents) {
            if (isConfigSet(document.block, registry)) {
                diagnostics.push(targetError(CONFIG_SET_UNEXPECTED, "--config-set cannot be set when compiling a ConfigSet.", document.filePath));
            }
        }
    }
    return diagnostics;
}
function returnedCollisions(runs) {
    const diagnostics = [];
    const owners = new Map();
    for (const { document, report } of runs) {
        for (const file of report.files) {
            const owner = owners.get(file.absolutePath);
            if (owner) {
                diagnostics.push(...collision(file.path, owner, document));
                continue;
            }
            owners.set(file.absolutePath, document);
        }
    }
    return uniqueDiagnostics(diagnostics);
}
/** One diagnostic per source file, so each file shows the collision. */
function collision(path, first, second) {
    const message = first.fqn === second.fqn
        ? `${path} is claimed by more than one artifact of ${first.fqn}.`
        : `${path} is the target of both ${first.fqn} and ${second.fqn}.`;
    const files = first.filePath === second.filePath ? [first.filePath] : [first.filePath, second.filePath];
    return files.map((file) => targetError(TARGET_COLLISION, message, file));
}
function renderOutputOf(files) {
    const entry = (file) => ({ path: file.path, content: file.content ?? "" });
    return {
        files: files.filter((file) => !file.rootFile).map(entry),
        rootFiles: files.filter((file) => file.rootFile).map(entry),
    };
}
function withoutContent({ content: _content, ...entry }) {
    return entry;
}
function configuredConfigSet(overrides) {
    const value = overrides.configSet;
    return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}
function configuredOutputDir(overrides) {
    const value = overrides.outputDir;
    return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}
//# sourceMappingURL=compile.js.map