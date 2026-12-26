import * as path from "node:path";
import type {
  CompiledOutput,
  EngineHostContext,
  GeometryEngineHost,
  PreparedGeometry,
} from "@machineblocks/geometry-engine";
import type { CollectedScad } from "@machineblocks/scad-renderer";
import type { OpenScadPayload } from "../engine.js";
import { collectWithImports, outputFile, warningsOf } from "./collect.js";
import { bindingPlanOf, customizationOf } from "./customization.js";
import { withLibraryAssets } from "./libraryAssets.js";
import { parameterSetNames, presetFileOf } from "./presets.js";

async function readText(context: EngineHostContext, file: string): Promise<string> {
  const content = await context.readFile(file);
  if (content === undefined) {
    throw new Error(`The compiled file ${path.basename(file)} is not available.`);
  }
  return typeof content === "string" ? content : new TextDecoder().decode(content);
}

/** The compiled entry .scad of an output; throws when the compile wrote none. */
async function entryOf(output: CompiledOutput, context: EngineHostContext): Promise<string> {
  const entry = outputFile(output, ".scad");
  if (!entry) {
    throw new Error("The compile produced no .scad file.");
  }
  await readText(context, entry);
  return entry;
}

async function collect(entry: string, output: CompiledOutput, context: EngineHostContext): Promise<CollectedScad> {
  return withLibraryAssets(await collectWithImports(entry, output, context), context.readFile);
}

export const host: GeometryEngineHost = {
  async prepareModel(output, context) {
    const entry = await entryOf(output, context);
    const collected = await collect(entry, output, context);
    const bindingPlan = bindingPlanOf(output, entry);
    const payload: OpenScadPayload = bindingPlan ? { collected, bindingPlan } : { collected };
    const prepared: PreparedGeometry = { payload, warnings: warningsOf(collected) };
    if (bindingPlan) {
      prepared.customization = customizationOf(bindingPlan);
    }
    return prepared;
  },

  async preparePresets(target, catalog, context) {
    const entry = await entryOf(target, context);
    const presetPath = presetFileOf(catalog, entry);
    if (!presetPath) {
      throw new Error("The catalog compile produced no preset .json file.");
    }
    const presetFile = await readText(context, presetPath);
    const parameterSets = parameterSetNames(presetFile, presetPath);
    const collected = await collect(entry, target, context);
    const payload: OpenScadPayload = { collected, presetFile };
    return { payload, warnings: warningsOf(collected), parameterSets };
  },
};
