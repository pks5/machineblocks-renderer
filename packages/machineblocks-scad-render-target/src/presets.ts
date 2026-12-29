import type { BlockDefinition, BlockInstance, LiteralValue, TypeExpression } from "@blockml/bom";
import type { RenderContext, RenderOutput } from "@blockml/compiler";
import { resolveEffectiveMembers, resolvePresets } from "@blockml/framework";
import { compositionChildren } from "./composition.js";
import { PRESET_CYCLE, errorOutput } from "./diagnostics.js";
import { presetParameterValue } from "./serialize.js";

type Registry = RenderContext["session"]["typeRegistry"];

export function renderPresetFile(
  block: BlockDefinition,
  registry: Registry,
  outputRelativePaths: readonly string[],
  targetFqn: string,
): RenderOutput {
  const instances = compositionChildren(block, "presets", registry).flatMap((child) =>
    child.kind === "blockInstance" ? [child.instance] : [],
  );
  // The merge is the framework's, so the JSON and an editor resolve presets alike.
  const merged = resolvePresets(instances, { file: block.source?.file ?? "" });
  const cycle = merged.diagnostics.find((diagnostic) => diagnostic.code === PRESET_CYCLE);
  if (cycle) {
    return errorOutput(PRESET_CYCLE, cycle.message, cycle.source);
  }
  const byId = new Map<string, BlockInstance>();
  for (const instance of instances) {
    const id = literalString(instance.id);
    if (id && !byId.has(id)) {
      byId.set(id, instance);
    }
  }
  const types = propertyTypesOf(targetFqn, registry);
  const defaults = defaultsFor(targetFqn, registry);
  const parameterSets: Record<string, Record<string, string>> = {};
  for (const preset of merged.presets) {
    const instance = byId.get(preset.id);
    const name = literalString(instance?.memberValues.name) ?? preset.id;
    const values: Record<string, string> = {};
    for (const [key, value] of Object.entries(preset.values)) {
      if (key === "name" || key === "basePresets") {
        continue;
      }
      const text = presetText(value, types.get(key));
      if (text === undefined || defaults.get(key) === text) {
        continue;
      }
      values[key] = text;
    }
    parameterSets[name] = values;
  }
  const content = `${JSON.stringify({ fileFormatVersion: "1", parameterSets }, null, 2)}\n`;
  return {
    files: outputRelativePaths.map((path) => ({ path, content })),
  };
}

/** A merged value in authored JSON form, written with the type T declares for the property. */
function presetText(
  value: unknown,
  propertyType: { typeFqn?: string; type?: TypeExpression } | undefined,
): string | undefined {
  const literal: LiteralValue = { kind: "literal", value, typeFqn: propertyType?.typeFqn ?? "" };
  // Without the registry, as before; see TODOS presetEnumToken.
  return presetParameterValue(literal, {
    ...(propertyType?.typeFqn ? { typeFqn: propertyType.typeFqn } : {}),
    ...(propertyType?.type ? { type: propertyType.type } : {}),
  });
}

/** Declared type of each effective property of T. */
function propertyTypesOf(
  typeFqn: string,
  registry: Registry,
): Map<string, { typeFqn?: string; type?: TypeExpression }> {
  const types = new Map<string, { typeFqn?: string; type?: TypeExpression }>();
  const definition = registry.get(typeFqn)?.block;
  if (!definition) {
    return types;
  }
  for (const member of resolveEffectiveMembers(definition, registry)) {
    if (member.kind === "property") {
      types.set(member.name, {
        ...(member.typeFqn ? { typeFqn: member.typeFqn } : {}),
        ...(member.type ? { type: member.type } : {}),
      });
    }
  }
  return types;
}

function defaultsFor(typeFqn: string, registry: Registry): Map<string, string> {
  const chain: BlockDefinition[] = [];
  const seen = new Set<string>();
  let fqn: string | undefined = typeFqn;
  while (fqn && !seen.has(fqn)) {
    seen.add(fqn);
    const definition: BlockDefinition | undefined = registry.get(fqn)?.block;
    if (!definition) {
      break;
    }
    chain.push(definition);
    fqn = definition.baseType;
  }
  const defaults = new Map<string, string>();
  for (const definition of chain.reverse()) {
    for (const member of definition.members) {
      if (member.kind !== "property" || !member.value || member.value.kind !== "literal") {
        continue;
      }
      const text = presetParameterValue(member.value);
      if (text !== undefined) {
        defaults.set(member.name, text);
      }
    }
  }
  return defaults;
}

function literalString(value: LiteralValue | BlockInstance["id"] | undefined): string | undefined {
  if (!value || value.kind !== "literal" || typeof value.value !== "string") {
    return undefined;
  }
  return value.value;
}
