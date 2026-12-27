import { resolve } from "node:path";
import {
  compileReportExitCode,
  formatCompileReport,
  formatValidateReport,
  validateReportExitCode,
  type CliOutputLine,
  type CompileReport,
  type ValidateReport,
} from "@blockml/cli";
import type { Diagnostic } from "@blockml/bom";
import { parseArgs, type CompileArgs, type HelpTopic, type ValidateArgs } from "./args.js";
import { compile } from "./compile.js";
import { COMPILE_USAGE, VALIDATE_USAGE, helpFor, usageFor } from "./help.js";
import { runInit } from "./init-command.js";
import { CLI_USAGE, cliError, stoppedCompile, stoppedValidate } from "./report.js";
import { runUpdate } from "./update-command.js";
import { validate } from "./validate.js";

/** Exit code and printed lines. With json, lines holds exactly one JSON document for stdout. */
export interface HostResult {
  code: number;
  lines: string[];
  json?: boolean;
}

export async function execute(argv: readonly string[], rootDir: string): Promise<HostResult> {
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

function compileOptions(args: CompileArgs, rootDir: string) {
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

function validateOptions(args: ValidateArgs, rootDir: string) {
  return { rootDir, all: args.all, ...(args.file !== undefined ? { file: args.file } : {}) };
}

/** compile and validate turn a usage error into a report; other commands print it. */
function usageResult(message: string, rootDir: string, topic: HelpTopic | undefined, json: boolean): HostResult {
  const diagnostics = [cliError(CLI_USAGE, message, resolve(rootDir))];
  if (topic === "compile") {
    return compileResult(stoppedCompile(resolve(rootDir), undefined, diagnostics), json);
  }
  if (topic === "validate") {
    return validateResult(stoppedValidate(diagnostics), json);
  }
  return { code: 2, lines: [message, "", usageFor(topic)] };
}

function compileResult(report: CompileReport, json: boolean): HostResult {
  const code = compileReportExitCode(report);
  if (json) {
    return jsonResult(report, code);
  }
  return { code, lines: withUsage(formatCompileReport(report), report.diagnostics, COMPILE_USAGE) };
}

function validateResult(report: ValidateReport, json: boolean): HostResult {
  const code = validateReportExitCode(report);
  if (json) {
    return jsonResult(report, code);
  }
  return { code, lines: withUsage(formatValidateReport(report), report.diagnostics, VALIDATE_USAGE) };
}

function jsonResult(report: CompileReport | ValidateReport, code: number): HostResult {
  return { code, lines: [JSON.stringify(report, null, 2)], json: true };
}

function withUsage(lines: readonly CliOutputLine[], diagnostics: readonly Diagnostic[], usage: string): string[] {
  const text = lines.map((line) => line.text);
  const misused = diagnostics.some((diagnostic) => diagnostic.severity === "error" && diagnostic.code === CLI_USAGE);
  return misused ? [...text, "", usage] : text;
}
