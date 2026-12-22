import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Diagnostic } from "@blockml/bom";
import { bootstrapProjectTypeRegistry, loadConfig, writeOutputFiles, type BomConfig } from "@blockml/cli";
import { compileToOutput, registerTarget, type RenderOutputFile } from "@blockml/compiler";
import { packageTargetOverrides, scanTypes } from "@blockml/framework";
import createRenderTarget, {
  CONFIG_SET_UNEXPECTED,
  DEFAULT_OUTPUT_DIR,
  SELECTOR_EMPTY,
  TARGET_COLLISION,
  TARGET_NAME,
  isConfigSet,
  isRenderBlock,
  plannedOutputPath,
} from "@machineblocks/render-target";
import type { CompileArgs } from "./args.js";

export interface HostResult {
  code: number;
  lines: string[];
}

export function runCompile(args: CompileArgs, rootDir: string): HostResult {
  let config: BomConfig;
  let overrides: Record<string, unknown>;
  try {
    config = loadConfig(rootDir);
    overrides = packageTargetOverrides(rootDir)[TARGET_NAME] ?? {};
  } catch (error) {
    return { code: 2, lines: [error instanceof Error ? error.message : String(error)] };
  }
  const outDir = args.out ?? configuredOutputDir(overrides) ?? DEFAULT_OUTPUT_DIR;
  const outputBasePath = resolve(rootDir, outDir);

  const bootstrap = bootstrapProjectTypeRegistry({ config, rootDir });
  const bootstrapErrors = bootstrap.diagnostics.filter((diagnostic) => diagnostic.severity === "error");
  if (bootstrapErrors.length > 0) {
    return { code: 1, lines: bootstrapErrors.map(formatDiagnostic) };
  }

  const scan = scanTypes([args.selector], bootstrap.registry);
  if (!scan.ok) {
    return { code: 2, lines: [scan.message] };
  }

  const selected = scan.hits.flatMap((fqn) => {
    const document = bootstrap.registry.get(fqn);
    if (!document || !isRenderBlock(document.block, bootstrap.registry)) {
      return [];
    }
    return [document];
  });
  if (selected.length === 0) {
    return {
      code: 1,
      lines: [`${SELECTOR_EMPTY}: No block matches selector ${args.selector}.`],
    };
  }

  const planned: Planned[] = [];
  const pathOwners = new Map<string, string>();
  for (const document of selected) {
    const output = plannedOutputPath(document.block, bootstrap.registry);
    if (!output.ok) {
      return { code: 1, lines: [`${output.code}: ${output.message}`] };
    }
    const pathClash = pathOwners.get(output.path);
    if (pathClash !== undefined) {
      return { code: 1, lines: [collision(output.path, pathClash, document.block.type)] };
    }
    pathOwners.set(output.path, document.block.type);
    const filePath = document.source.filePath;
    if (!filePath) {
      return { code: 1, lines: [`${document.block.type} has no source file.`] };
    }
    planned.push({ sourceFqn: document.block.type, filePath });
  }

  if (args.configSet !== undefined && selected.some((document) => isConfigSet(document.block, bootstrap.registry))) {
    return {
      code: 1,
      lines: [`${CONFIG_SET_UNEXPECTED}: --config-set cannot be set when compiling a ConfigSet.`],
    };
  }

  registerTarget(createRenderTarget());
  const targetOptions: Record<string, unknown> = { ...overrides };
  if (args.configSet !== undefined) {
    targetOptions.configSet = args.configSet;
  }
  const files: RenderOutputFile[] = [];
  for (const item of planned) {
    const source = readFileSync(item.filePath, "utf8");
    const result = compileToOutput(
      {
        scope: { kind: "document", document: { source, filePath: item.filePath } },
        targetOptions,
      },
      TARGET_NAME,
      {
        typeRegistry: bootstrap.registry,
        rootDir,
        outputBasePath,
      },
    );
    const errors = result.diagnostics.filter((diagnostic) => diagnostic.severity === "error");
    if (!result.success || errors.length > 0 || !result.output || result.output.files.length === 0) {
      const lines = errors.map(formatDiagnostic);
      if (lines.length === 0) {
        lines.push(`${item.sourceFqn} produced no output.`);
      }
      return { code: 1, lines };
    }
    files.push(...result.output.files);
  }

  const writtenPaths = new Set<string>();
  for (const file of files) {
    if (writtenPaths.has(file.path)) {
      return {
        code: 1,
        lines: [`${TARGET_COLLISION}: ${file.path} is claimed by more than one artifact.`],
      };
    }
    writtenPaths.add(file.path);
  }

  writeOutputFiles({ files }, outDir, rootDir, { cleanOutDir: false });
  return { code: 0, lines: [`Wrote ${files.length} file(s) to ${outputBasePath}`] };
}

interface Planned {
  sourceFqn: string;
  filePath: string;
}

function configuredOutputDir(overrides: Record<string, unknown>): string | undefined {
  const value = overrides.outputDir;
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function collision(target: string, firstSource: string, secondSource: string): string {
  return `${TARGET_COLLISION}: ${target} is the target of both ${firstSource} and ${secondSource}.`;
}

function formatDiagnostic(diagnostic: Diagnostic): string {
  const source = diagnostic.source;
  const where = source?.file ? `${source.file}:${source.line}:${source.column} ` : "";
  return `${where}${diagnostic.code}: ${diagnostic.message}`;
}
