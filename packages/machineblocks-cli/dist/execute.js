import { resolve } from "node:path";
import { compileReportExitCode, formatCompileReport, formatValidateReport, validateReportExitCode, } from "@blockml/cli";
import { parseArgs } from "./args.js";
import { compile } from "./compile.js";
import { COMPILE_USAGE, VALIDATE_USAGE, helpFor, usageFor } from "./help.js";
import { runInit } from "./init-command.js";
import { CLI_USAGE, cliError, stoppedCompile, stoppedValidate } from "./report.js";
import { runUpdate } from "./update-command.js";
import { validate } from "./validate.js";
export async function execute(argv, rootDir) {
    const parsed = parseArgs(argv);
    if (parsed.command === "help") {
        return { code: 0, lines: [helpFor(parsed.topic)] };
    }
    if (parsed.command === "usage") {
        return usageResult(parsed.message, rootDir, parsed.topic, parsed.json === true);
    }
    if (parsed.command === "validate") {
        return validateResult(validate(validateOptions(parsed, rootDir)), parsed.json);
    }
    if (parsed.command === "init") {
        return runInit(parsed, rootDir);
    }
    if (parsed.command === "update") {
        return runUpdate(parsed.noInstall, rootDir);
    }
    return compileResult(await compile(compileOptions(parsed, rootDir)), parsed.json);
}
function compileOptions(args, rootDir) {
    return {
        rootDir,
        write: true,
        ...(args.selector !== undefined ? { selector: args.selector } : {}),
        ...(args.file !== undefined ? { file: args.file } : {}),
        ...(args.engine !== undefined ? { engine: args.engine } : {}),
        ...(args.configSet !== undefined ? { configSet: args.configSet } : {}),
        ...(args.out !== undefined ? { out: args.out } : {}),
    };
}
function validateOptions(args, rootDir) {
    return { rootDir, all: args.all, ...(args.file !== undefined ? { file: args.file } : {}) };
}
/** compile and validate turn a usage error into a report; other commands print it. */
function usageResult(message, rootDir, topic, json) {
    const diagnostics = [cliError(CLI_USAGE, message, resolve(rootDir))];
    if (topic === "compile") {
        return compileResult(stoppedCompile(resolve(rootDir), undefined, diagnostics), json);
    }
    if (topic === "validate") {
        return validateResult(stoppedValidate(diagnostics), json);
    }
    return { code: 2, lines: [message, "", usageFor(topic)] };
}
function compileResult(report, json) {
    const code = compileReportExitCode(report);
    if (json) {
        return jsonResult(report, code);
    }
    return { code, lines: withUsage(formatCompileReport(report), report.diagnostics, COMPILE_USAGE) };
}
function validateResult(report, json) {
    const code = validateReportExitCode(report);
    if (json) {
        return jsonResult(report, code);
    }
    return { code, lines: withUsage(formatValidateReport(report), report.diagnostics, VALIDATE_USAGE) };
}
function jsonResult(report, code) {
    return { code, lines: [JSON.stringify(report, null, 2)], json: true };
}
function withUsage(lines, diagnostics, usage) {
    const text = lines.map((line) => line.text);
    const misused = diagnostics.some((diagnostic) => diagnostic.severity === "error" && diagnostic.code === CLI_USAGE);
    return misused ? [...text, "", usage] : text;
}
//# sourceMappingURL=execute.js.map