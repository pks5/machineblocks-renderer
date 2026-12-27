import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import type { AggregationDefinition, BlockDefinition, LiteralValue } from "@blockml/bom";
import { BomBuilder } from "@blockml/builder";
import { generateAgentsMd, initProject } from "@blockml/cli";
import { parse } from "@blockml/parser";
import { serialize } from "@blockml/serializer";
import type { InitArgs } from "./args.js";
import type { HostResult } from "./execute.js";

const CLI_PACKAGE = "@machineblocks/cli";
const MACHINEBLOCKS_CORE = "@machineblocks/core";
const SCAD_LIBRARY = "@machineblocks/scad-library";
const RENDER_TARGET = "@machineblocks/scad-render-target";
const LEGACY_RENDER_TARGET = "@machineblocks/render-target";
const BLOCKML_CORE = "@blockml/core";
const MACHINEBLOCKS_LIBRARY = "com.machineblocks.bml.Library";
const MACHINEBLOCKS_NAMESPACE = "com.machineblocks.bml";
const BLOCK_LIBRARY_BASE = "org.blockml.bml.core.BlockLibrary";
const CONFIG_SET = "com.machineblocks.bml.core.ConfigSet";
const CONFIG_PROFILE = "com.machineblocks.bml.core.ConfigProfile";
const DEFAULT_CONFIG_SET = "DefaultConfigSet";
const DEFAULT_PROFILE = "default";
const DEMO_BRICKS_SEGMENT = "bricks";
const DEMO_BRICKS_PACKAGE = `${MACHINEBLOCKS_NAMESPACE}.${DEMO_BRICKS_SEGMENT}`;

export function runInit(args: InitArgs, rootDir: string): HostResult {
  const scaffold = initProject({
    packageFqn: args.packageFqn,
    rootDir,
    ...(args.srcDir === undefined ? {} : { srcDir: args.srcDir }),
    noInstall: true,
  });
  const lines = scaffold.lines.map((line) => line.text);
  if (scaffold.code !== 0) {
    return { code: scaffold.code, lines };
  }

  const srcDir = args.srcDir?.trim() || "blocks";
  const dependency = ensureCliDevDependency(rootDir);
  lines.push(...dependency.lines);
  if (dependency.code !== 0) {
    return { code: dependency.code, lines };
  }

  const core = ensureDependency(rootDir, MACHINEBLOCKS_CORE, BLOCKML_CORE);
  lines.push(...core.lines);
  if (core.code !== 0) {
    return { code: core.code, lines };
  }

  const scadLibrary = ensureDependency(rootDir, SCAD_LIBRARY, MACHINEBLOCKS_CORE);
  lines.push(...scadLibrary.lines);
  if (scadLibrary.code !== 0) {
    return { code: scadLibrary.code, lines };
  }

  const target = ensureRenderTargetDevDependency(rootDir);
  lines.push(...target.lines);
  if (target.code !== 0) {
    return { code: target.code, lines };
  }

  const library = ensureLibraryDependency(rootDir, srcDir, args.packageFqn);
  lines.push(...library.lines);
  if (library.code !== 0) {
    return { code: library.code, lines };
  }

  const configSet = ensureDefaultConfigSet(rootDir, srcDir, args.packageFqn);
  lines.push(...configSet.lines);
  if (configSet.code !== 0) {
    return { code: configSet.code, lines };
  }

  const bricks = ensureDemoBricks(rootDir, srcDir, args.packageFqn);
  lines.push(...bricks.lines);
  if (bricks.code !== 0) {
    return { code: bricks.code, lines };
  }

  if (args.noInstall) {
    return { code: 0, lines };
  }

  // initProject skipped npm install and AGENTS.md so the profile lands first.
  // Default matches blockml init: install, then generate.
  const kept = lines.filter((line) => !line.startsWith("Next:"));
  const installed = npmInstall(rootDir);
  if (installed.code !== 0) {
    return { code: installed.code, lines: [...kept, ...installed.lines] };
  }
  return {
    code: 0,
    lines: [...kept, ...installed.lines, ...agentsMdAfterInstall(rootDir, srcDir)],
  };
}

function agentsMdAfterInstall(rootDir: string, srcDir: string): string[] {
  return generateAgentsMd({ rootDir, srcDir }).lines.map((line) => line.text);
}

function ensureCliDevDependency(rootDir: string): HostResult {
  const pkgPath = join(rootDir, "package.json");
  let pkg: {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  try {
    pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as typeof pkg;
  } catch {
    return { code: 2, lines: ["Could not parse package.json."] };
  }
  if (pkg.dependencies?.[CLI_PACKAGE] !== undefined || pkg.devDependencies?.[CLI_PACKAGE] !== undefined) {
    return { code: 0, lines: [`Skipped existing ${CLI_PACKAGE}`] };
  }
  pkg.devDependencies = { ...pkg.devDependencies, [CLI_PACKAGE]: `^${ownVersion()}` };
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, "utf8");
  return { code: 0, lines: [`Recorded devDependency ${CLI_PACKAGE}`] };
}

function ensureRenderTargetDevDependency(rootDir: string): HostResult {
  const pkgPath = join(rootDir, "package.json");
  let pkg: {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  try {
    pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as typeof pkg;
  } catch {
    return { code: 2, lines: ["Could not parse package.json."] };
  }
  const lines: string[] = [];
  const replaced = replaceLegacyRenderTarget(pkg);
  lines.push(...replaced);
  if (pkg.dependencies?.[RENDER_TARGET] !== undefined || pkg.devDependencies?.[RENDER_TARGET] !== undefined) {
    if (replaced.length > 0) {
      writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, "utf8");
      return { code: 0, lines };
    }
    lines.push(`Skipped existing ${RENDER_TARGET}`);
    return { code: 0, lines };
  }
  pkg.devDependencies = { ...pkg.devDependencies, [RENDER_TARGET]: ownRange(RENDER_TARGET) };
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, "utf8");
  lines.push(`Recorded devDependency ${RENDER_TARGET}`);
  return { code: 0, lines };
}

function replaceLegacyRenderTarget(pkg: {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}): string[] {
  const lines: string[] = [];
  for (const field of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"] as const) {
    const rec = pkg[field];
    if (rec?.[LEGACY_RENDER_TARGET] === undefined) {
      continue;
    }
    const specifier = rec[LEGACY_RENDER_TARGET];
    delete rec[LEGACY_RENDER_TARGET];
    if (pkg.dependencies?.[RENDER_TARGET] === undefined && pkg.devDependencies?.[RENDER_TARGET] === undefined
      && pkg.peerDependencies?.[RENDER_TARGET] === undefined && pkg.optionalDependencies?.[RENDER_TARGET] === undefined) {
      rec[RENDER_TARGET] = specifier ?? ownRange(RENDER_TARGET);
    }
    lines.push(`Replaced ${field}.${LEGACY_RENDER_TARGET} with ${RENDER_TARGET}`);
  }
  return lines;
}

/** Records a runtime dependency beside `after`, unless the project already lists it. */
function ensureDependency(rootDir: string, name: string, after: string): HostResult {
  const pkgPath = join(rootDir, "package.json");
  let pkg: {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  try {
    pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as typeof pkg;
  } catch {
    return { code: 2, lines: ["Could not parse package.json."] };
  }
  if (pkg.dependencies?.[name] !== undefined || pkg.devDependencies?.[name] !== undefined) {
    return { code: 0, lines: [`Skipped existing ${name}`] };
  }
  pkg.dependencies = insertAfter(pkg.dependencies ?? {}, after, name, ownRange(name));
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, "utf8");
  return { code: 0, lines: [`Recorded dependency ${name}`] };
}

function insertAfter(
  record: Record<string, string>,
  after: string,
  key: string,
  value: string,
): Record<string, string> {
  const entries = Object.entries(record);
  const index = entries.findIndex(([name]) => name === after);
  if (index < 0) {
    return { ...record, [key]: value };
  }
  entries.splice(index + 1, 0, [key, value]);
  return Object.fromEntries(entries);
}

function ensureLibraryDependency(rootDir: string, srcDir: string, packageFqn: string): HostResult {
  const libraryPath = join(rootDir, srcDir, ...packageFqn.split("."), "Library.bml");
  const display = displayPath(libraryPath, rootDir);
  if (!existsSync(libraryPath)) {
    return { code: 1, lines: [`Library not found: ${display}`] };
  }
  const parsed = parse(readFileSync(libraryPath, "utf8"), { filePath: libraryPath });
  if (!parsed.success || parsed.document === null) {
    return { code: 1, lines: [`Failed to parse ${display}`] };
  }
  const present = dependsOn(parsed.document.block, MACHINEBLOCKS_LIBRARY);
  const builder = BomBuilder.edit(parsed.document);
  if (!present) {
    if (!dependenciesAggregation(parsed.document.block)) {
      builder.addAggregation({ name: "dependencies", typeFqn: BLOCK_LIBRARY_BASE, override: true });
    }
    builder.ensureNamespaceBinding("mb", MACHINEBLOCKS_NAMESPACE);
    builder.addCompositionChild("dependencies", MACHINEBLOCKS_LIBRARY);
  }
  const document = builder.seal();
  const widened = allowSeveralDependencies(document.block);
  if (present && !widened) {
    return { code: 0, lines: [`Skipped existing ${MACHINEBLOCKS_LIBRARY}`] };
  }
  const emitted = serialize(document);
  if (!emitted.success || emitted.text === null) {
    return { code: 1, lines: [`Failed to serialize ${display}`] };
  }
  writeFileSync(libraryPath, emitted.text, "utf8");
  return { code: 0, lines: [`Updated ${display}`] };
}

function ensureDefaultConfigSet(rootDir: string, srcDir: string, packageFqn: string): HostResult {
  const filePath = join(rootDir, srcDir, ...packageFqn.split("."), `${DEFAULT_CONFIG_SET}.bml`);
  const display = displayPath(filePath, rootDir);
  if (existsSync(filePath)) {
    return { code: 0, lines: [`Skipped existing ${display}`] };
  }
  const builder = BomBuilder.create({
    type: `${packageFqn}.${DEFAULT_CONFIG_SET}`,
    name: DEFAULT_CONFIG_SET,
    baseType: CONFIG_SET,
    is: "A default config profile set",
    filePath,
  });
  builder.addAggregation({ name: "profiles", typeFqn: CONFIG_PROFILE, override: true });
  builder.addCompositionChild("profiles", CONFIG_PROFILE);
  const document = builder.seal();
  const aggregation = profilesAggregation(document.block);
  const child = aggregation?.composition?.children[0];
  if (!aggregation || !child || child.kind !== "blockInstance") {
    return { code: 1, lines: [`Failed to build ${display}`] };
  }
  delete aggregation.type;
  child.instance.id = profileLiteral(DEFAULT_PROFILE);
  child.instance.memberValues.name = { ...profileLiteral(DEFAULT_PROFILE), authoredPlacement: "attribute" };
  const emitted = serialize(document);
  if (!emitted.success || emitted.text === null) {
    return { code: 1, lines: [`Failed to serialize ${display}`] };
  }
  writeFileSync(filePath, emitted.text, "utf8");
  return { code: 0, lines: [`Created ${display}`] };
}

function profileLiteral(value: string): LiteralValue {
  return { kind: "literal", value, typeFqn: CONFIG_PROFILE };
}

/** Copies every file from the core bricks package and rewrites that package to the project. */
function ensureDemoBricks(rootDir: string, srcDir: string, packageFqn: string): HostResult {
  const sourceDir = coreBricksDir();
  if (sourceDir === undefined) {
    return { code: 1, lines: [`Demo bricks package not found in ${MACHINEBLOCKS_CORE}.`] };
  }
  const targetPackage = `${packageFqn}.${DEMO_BRICKS_SEGMENT}`;
  const targetDir = join(rootDir, srcDir, ...targetPackage.split("."));
  const lines: string[] = [];
  try {
    mkdirSync(targetDir, { recursive: true });
    for (const relativeFile of listFiles(sourceDir)) {
      const from = join(sourceDir, relativeFile);
      const to = join(targetDir, relativeFile);
      const display = displayPath(to, rootDir);
      if (existsSync(to)) {
        lines.push(`Skipped existing ${display}`);
        continue;
      }
      mkdirSync(dirname(to), { recursive: true });
      if (relativeFile.endsWith(".bml")) {
        const rewritten = readFileSync(from, "utf8").split(DEMO_BRICKS_PACKAGE).join(targetPackage);
        writeFileSync(to, rewritten, "utf8");
      } else {
        writeFileSync(to, readFileSync(from));
      }
      lines.push(`Created ${display}`);
    }
  } catch {
    return { code: 1, lines: [`Failed to copy demo bricks into ${displayPath(targetDir, rootDir)}`] };
  }
  return { code: 0, lines };
}

function coreBricksDir(): string | undefined {
  try {
    const require = createRequire(import.meta.url);
    const coreRoot = dirname(require.resolve(`${MACHINEBLOCKS_CORE}/package.json`));
    const pkg = JSON.parse(readFileSync(join(coreRoot, "package.json"), "utf8")) as {
      blockml?: { library?: string };
    };
    const library = pkg.blockml?.library;
    if (library === undefined || library.trim() === "") {
      return undefined;
    }
    const bricksDir = join(dirname(join(coreRoot, library)), DEMO_BRICKS_SEGMENT);
    return existsSync(bricksDir) ? bricksDir : undefined;
  } catch {
    return undefined;
  }
}

function listFiles(dir: string, prefix = ""): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const relativeFile = prefix === "" ? entry.name : join(prefix, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFiles(join(dir, entry.name), relativeFile));
    } else if (entry.isFile()) {
      files.push(relativeFile);
    }
  }
  return files.sort();
}

function profilesAggregation(block: BlockDefinition): AggregationDefinition | undefined {
  const member = block.members.find((entry) => entry.kind === "aggregation" && entry.name === "profiles");
  return member?.kind === "aggregation" ? member : undefined;
}

function dependsOn(block: BlockDefinition, typeFqn: string): boolean {
  const aggregation = dependenciesAggregation(block);
  if (!aggregation?.composition) {
    return false;
  }
  return aggregation.composition.children.some(
    (child) => child.kind === "blockInstance" && child.instance.typeFqn === typeFqn,
  );
}

/** Turns an authored single type into a list type when there are several dependencies. Returns whether it changed. */
function allowSeveralDependencies(block: BlockDefinition): boolean {
  const aggregation = dependenciesAggregation(block);
  const type = aggregation?.type;
  if (type?.kind !== "named" || type.multiplicity || (aggregation?.composition?.children.length ?? 0) < 2) {
    return false;
  }
  type.multiplicity = { min: 0, max: "*" };
  return true;
}

function dependenciesAggregation(block: BlockDefinition): AggregationDefinition | undefined {
  const member = block.members.find((entry) => entry.kind === "aggregation" && entry.name === "dependencies");
  return member?.kind === "aggregation" ? member : undefined;
}

function npmInstall(rootDir: string): HostResult {
  const result = spawnSync("npm", ["install"], { cwd: rootDir, stdio: "inherit" });
  if (result.status !== 0) {
    return { code: 1, lines: ["npm install failed."] };
  }
  return { code: 0, lines: [] };
}

function ownPackageJson(): { version?: string; dependencies?: Record<string, string> } {
  const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
  return JSON.parse(readFileSync(join(packageRoot, "package.json"), "utf8")) as {
    version?: string;
    dependencies?: Record<string, string>;
  };
}

function ownVersion(): string {
  return ownPackageJson().version ?? "0.0.0";
}

function ownRange(name: string): string {
  return ownPackageJson().dependencies?.[name] ?? "^0.0.0";
}

function displayPath(file: string, rootDir: string): string {
  const rel = relative(rootDir, file);
  return rel && !rel.startsWith("..") ? rel : file;
}
