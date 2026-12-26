import type { BlockDefinition, BlockInstance, LiteralValue, SourceLocation } from "@blockml/bom";
import type { RenderContext, RenderOutput } from "@blockml/compiler";
import { artifactExtension, compositionChildren } from "./composition.js";
import {
  CONFIG_PROFILE_INCOMPLETE,
  CONFIG_SET_MISSING,
  CONFIG_SET_UNKNOWN,
  errorOutput,
} from "./diagnostics.js";
import { isConfigSet, isRenderBlock } from "./dispatch.js";
import { hiddenCustomizer, moduleNameForManifestation } from "./naming.js";
import { dirnamePosix, joinPosix, relativePosix } from "./paths.js";
import { generatedFilePath, isInside, normalize } from "./project.js";
import { isIdentifier, serializeLiteral } from "./serialize.js";
import { withSourceMap } from "./source-map.js";
import { CONFIG_SET_FQN, RENDER_TARGET_VERSION } from "./version.js";

type Registry = RenderContext["session"]["typeRegistry"];

const CONFIG_SET_FILE = "com/machineblocks/bml/core/ConfigSet.bml";

export interface ConfigPrelude {
  useLine: string;
  /** [Config] tab and the configProfile assignment. */
  dropdown: string;
  /** Assignment of hlp_config from the selected set. */
  hidden: string;
  /** Default configProfile, the id of the first profile. */
  profile: string;
  /** FQN of the selected ConfigSet. */
  configSet: string;
  /** Profiles of the selected set, in declaration order. */
  profiles: { id: string; name: string }[];
  /** Customizer variable that selects the profile. */
  variable: string;
}

const PROFILE_VARIABLE = "configProfile";

interface ProfileEntry {
  key: string;
  scad: string;
}

interface Profile {
  id: string;
  name: string;
  entries: ProfileEntry[];
  source: SourceLocation;
}

interface ProfileFailure {
  ok: false;
  code: string;
  message: string;
  source: SourceLocation;
}

export function needsConfigSet(block: BlockDefinition, registry: Registry): boolean {
  if (!isRenderBlock(block, registry) || isConfigSet(block, registry)) {
    return false;
  }
  return artifactExtension(block, registry) !== "json";
}

export function resolveConfigSet(
  registry: Registry,
  sourceRoot: string,
): { ok: true; fqn: string } | { ok: false; code: string; message: string } {
  const project = firstConcrete(registry, sourceRoot);
  if (project) {
    return { ok: true, fqn: project };
  }
  const coreRoot = coreBlocksRoot(registry);
  const core = coreRoot === undefined ? undefined : firstConcrete(registry, coreRoot);
  if (core) {
    return { ok: true, fqn: core };
  }
  return {
    ok: false,
    code: CONFIG_SET_MISSING,
    message: "No concrete ConfigSet in the project or in @machineblocks/core.",
  };
}

export function requireConfigSet(
  registry: Registry,
  fqn: string,
): { ok: true; fqn: string } | { ok: false; code: string; message: string } {
  const document = registry.get(fqn);
  if (!document || !isConfigSet(document.block, registry) || document.block.abstract === true) {
    return {
      ok: false,
      code: CONFIG_SET_UNKNOWN,
      message: `${fqn} is not a concrete ConfigSet.`,
    };
  }
  return { ok: true, fqn };
}

export function renderConfigSetFile(
  block: BlockDefinition,
  outputRelativePath: string,
  registry: Registry,
): RenderOutput {
  const profiles = readProfiles(block, registry);
  if (!profiles.ok) {
    return errorOutput(profiles.code, profiles.message, profiles.source);
  }
  const filename = outputRelativePath.split("/").pop() ?? `${block.name}.scad`;
  const moduleBase = moduleNameForManifestation(block.type);
  const functions = [
    configFunction(moduleBase, profiles.profiles),
    ...profiles.profiles.map((profile) => profileFunction(moduleBase, profile)),
  ];
  const content = `${header(block, filename)}

/* Optional Global Functions */
${functions.join("\n\n")}
`;
  return { files: withSourceMap(block, { path: outputRelativePath, content }) };
}

export function loadConfigPrelude(
  registry: Registry,
  configSetFqn: string | undefined,
  outputRelativePath: string,
  outputBasePath: string,
  sourceRoot: string | undefined,
): { ok: true; prelude: ConfigPrelude } | { ok: false; output: RenderOutput } {
  if (!configSetFqn) {
    return { ok: false, output: errorOutput(CONFIG_SET_MISSING, "No ConfigSet was selected for this compile.") };
  }
  const named = requireConfigSet(registry, configSetFqn);
  if (!named.ok) {
    return { ok: false, output: errorOutput(named.code, named.message) };
  }
  const document = registry.get(named.fqn);
  if (!document) {
    return { ok: false, output: errorOutput(CONFIG_SET_UNKNOWN, `${named.fqn} is not a concrete ConfigSet.`) };
  }
  const profiles = readProfiles(document.block, registry);
  if (!profiles.ok) {
    return { ok: false, output: errorOutput(profiles.code, profiles.message, profiles.source) };
  }
  const outputDir = dirnamePosix(joinPosix(outputBasePath, outputRelativePath));
  const target = generatedFilePath(
    { fqn: document.block.type, filePath: document.source.filePath },
    "scad",
    outputBasePath,
    sourceRoot,
  );
  const options = profiles.profiles.map((profile) => `${profile.id}:${profile.name}`).join(", ");
  const first = profiles.profiles[0];
  if (!first) {
    return {
      ok: false,
      output: errorOutput(CONFIG_PROFILE_INCOMPLETE, "A ConfigSet needs at least one profile.", document.block.source),
    };
  }
  const functionName = `${moduleNameForManifestation(document.block.type)}__func__config`;
  return {
    ok: true,
    prelude: {
      useLine: `use <${relativePosix(outputDir, target)}>;`,
      dropdown: `/* [Config] */
// Config profile
${PROFILE_VARIABLE} = "${first.id}"; // [${options}]`,
      hidden: `${hiddenCustomizer("config")} = ${functionName}(${PROFILE_VARIABLE});`,
      profile: first.id,
      configSet: document.block.type,
      profiles: profiles.profiles.map((profile) => ({ id: profile.id, name: profile.name })),
      variable: PROFILE_VARIABLE,
    },
  };
}

function readProfiles(
  block: BlockDefinition,
  registry: Registry,
): { ok: true; profiles: Profile[] } | ProfileFailure {
  const source = block.source ?? { file: "", line: 1, column: 1 };
  const profiles: Profile[] = [];
  const seen = new Set<string>();
  for (const child of compositionChildren(block, "profiles")) {
    if (child.kind !== "blockInstance") {
      continue;
    }
    const profile = profileOf(child.instance, registry, source);
    if (!profile.ok) {
      return profile;
    }
    if (seen.has(profile.profile.id)) {
      return {
        ok: false,
        code: CONFIG_PROFILE_INCOMPLETE,
        message: `${profile.profile.id} is used by more than one profile.`,
        source: profile.profile.source,
      };
    }
    seen.add(profile.profile.id);
    profiles.push(profile.profile);
  }
  if (profiles.length === 0) {
    return {
      ok: false,
      code: CONFIG_PROFILE_INCOMPLETE,
      message: "A ConfigSet needs at least one profile.",
      source,
    };
  }
  return { ok: true, profiles };
}

function profileOf(
  instance: BlockInstance,
  registry: Registry,
  fallback: SourceLocation,
): { ok: true; profile: Profile } | ProfileFailure {
  const source = instance.source ?? fallback;
  const id = literalString(instance.id);
  if (!id || !isIdentifier(id)) {
    return {
      ok: false,
      code: CONFIG_PROFILE_INCOMPLETE,
      message: id ? `${id} is not a SCAD identifier.` : "A profile needs a bml:id.",
      source,
    };
  }
  const name = literalString(instance.memberValues.name);
  if (!name) {
    return {
      ok: false,
      code: CONFIG_PROFILE_INCOMPLETE,
      message: `Profile ${id} needs a name.`,
      source,
    };
  }
  const entries: ProfileEntry[] = [];
  for (const [key, value] of Object.entries(instance.memberValues)) {
    if (key === "name") {
      continue;
    }
    if (!value || value.kind !== "literal") {
      return {
        ok: false,
        code: CONFIG_PROFILE_INCOMPLETE,
        message: `Profile ${id} property ${key} cannot be serialized.`,
        source,
      };
    }
    const scad = serializeLiteral(value, { registry });
    if (scad === undefined) {
      return {
        ok: false,
        code: CONFIG_PROFILE_INCOMPLETE,
        message: `Profile ${id} property ${key} cannot be serialized.`,
        source,
      };
    }
    entries.push({ key, scad });
  }
  return { ok: true, profile: { id, name, entries, source } };
}

function literalString(value: BlockInstance["id"] | BlockInstance["memberValues"][string] | undefined): string | undefined {
  if (!value || value.kind !== "literal" || typeof (value as LiteralValue).value !== "string") {
    return undefined;
  }
  return (value as LiteralValue).value as string;
}

function configFunction(moduleBase: string, profiles: readonly Profile[]): string {
  const lines = [`function ${moduleBase}__func__config(profile) =`];
  profiles.forEach((profile, index) => {
    const call = `${moduleBase}__func__${profile.id}()`;
    if (index === 0) {
      lines.push("    // if");
      lines.push(`    profile == "${profile.id}" ? ${call}`);
      return;
    }
    lines.push("    // else if");
    lines.push(`    : profile == "${profile.id}" ? ${call}`);
  });
  const first = profiles[0];
  lines.push("    // else");
  lines.push(`    : ${moduleBase}__func__${first?.id ?? ""}();`);
  return lines.join("\n");
}

function profileFunction(moduleBase: string, profile: Profile): string {
  if (profile.entries.length === 0) {
    return `function ${moduleBase}__func__${profile.id}() = [];`;
  }
  const rows = profile.entries.map((entry) => `    ["${entry.key}", ${entry.scad}]`).join(",\n");
  return `function ${moduleBase}__func__${profile.id}() = [\n${rows}\n];`;
}

function header(block: BlockDefinition, filename: string): string {
  return `/**
 * MachineBlocks.com Block File
 *
 * Name: ${block.name}
 * Filename: ${filename}
 * Package: ${block.type}
 * Generated by: machineblocks-render-target (${RENDER_TARGET_VERSION})
 */`;
}

function firstConcrete(registry: Registry, root: string): string | undefined {
  const hits: { fqn: string; path: string }[] = [];
  for (const fqn of registry.keys()) {
    const document = registry.get(fqn);
    if (!document || document.block.abstract === true || !isConfigSet(document.block, registry)) {
      continue;
    }
    if (!isInside(document.source.filePath, root)) {
      continue;
    }
    hits.push({ fqn, path: relativeTo(document.source.filePath, root) });
  }
  hits.sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
  return hits[0]?.fqn;
}

function coreBlocksRoot(registry: Registry): string | undefined {
  const file = normalize(registry.get(CONFIG_SET_FQN)?.source.filePath ?? "");
  const marker = `/${CONFIG_SET_FILE}`;
  const index = file.lastIndexOf(marker);
  if (index <= 0) {
    return undefined;
  }
  return file.slice(0, index);
}

function relativeTo(file: string, root: string): string {
  return normalize(file).slice(normalize(root).length + 1);
}
