import { resolveEffectiveMembers } from "@blockml/framework";
import { bindingVariables } from "./binding.js";
import { needsConfigSet, requireConfigSet, resolveConfigSet } from "./config-set.js";
import { BINDINGS_UNSUPPORTED } from "./diagnostics.js";
import { baseTypeChain } from "@machineblocks/render";
import { pathForManifestation } from "./naming.js";
import { buildBlockFile } from "./processors.js";
import { sourceRootFor } from "./project.js";
import { parseScadLiteral } from "./scad-value.js";
import { BLOCK_FQN, BLOCK_PRESETS_FQN, CONFIG_SET_FQN, SET_FQN } from "./version.js";
/** Placeholders: the plan reads the section data, not the use paths of the file. */
const PLAN_BASE_PATH = "/";
const PLAN_MB_LIB_PATH = "/";
/**
 * Binding plan of a block on the block path. Runs the same build as the
 * writer and reads the customizer section data it produced.
 */
export function customizerBindings(block, registry, options = {}) {
    if (!onBlockPath(block, registry)) {
        return {
            ok: false,
            code: BINDINGS_UNSUPPORTED,
            message: `${block.type} is not compiled on the block path; Sets, ConfigSets, and BlockPresets have no binding plan.`,
        };
    }
    const filePath = options.sourceFilePath ?? registry.get(block.type)?.source.filePath;
    const sourceRoot = filePath ? sourceRootFor(filePath, block.type) : undefined;
    let configSet;
    if (needsConfigSet(block, registry)) {
        const resolved = options.configSet !== undefined
            ? requireConfigSet(registry, options.configSet)
            : resolveConfigSet(registry, sourceRoot ?? "");
        if (!resolved.ok) {
            return resolved;
        }
        configSet = resolved.fqn;
    }
    const build = buildBlockFile(block, pathForManifestation(block.type, "scad"), PLAN_BASE_PATH, PLAN_MB_LIB_PATH, registry, configSet);
    if (!build.section) {
        const error = build.output.diagnostics?.find((diagnostic) => diagnostic.severity === "error");
        return {
            ok: false,
            code: error?.code ?? BINDINGS_UNSUPPORTED,
            message: error?.message ?? `${block.type} has no customizer section.`,
        };
    }
    return { ok: true, plan: planOf(block, registry, build.section) };
}
/** Nearest processor base type is Block, as selectProcessor picks it. */
function onBlockPath(block, registry) {
    const chain = baseTypeChain(block, registry);
    const nearest = [SET_FQN, CONFIG_SET_FQN, BLOCK_PRESETS_FQN, BLOCK_FQN]
        .map((fqn) => ({ fqn, index: chain.indexOf(fqn) }))
        .filter((entry) => entry.index >= 0)
        .sort((left, right) => left.index - right.index)[0];
    return nearest?.fqn === BLOCK_FQN;
}
function planOf(block, registry, section) {
    const own = new Map(block.members.flatMap((member) => (member.kind === "property" ? [[member.name, member]] : [])));
    const values = section.path === "leaf"
        ? new Map(section.slots.map((slot) => [slot.name, slot]))
        : new Map(section.ready.flatMap((property) => property.scad === undefined ? [] : [[property.name, { ...property, scad: property.scad }]]));
    const variables = [{ name: section.config.variable, value: section.config.profile, source: "config" }];
    const properties = [];
    for (const member of resolveEffectiveMembers(block, registry)) {
        if (member.kind !== "property") {
            continue;
        }
        const entry = {
            name: member.name,
            status: "notEmitted",
            declaredBy: declaredBy(block, member.name, registry),
        };
        if (member.typeFqn) {
            entry.typeFqn = member.typeFqn;
        }
        const declared = own.get(member.name);
        if (declared?.value?.kind === "literal") {
            entry.value = declared.value.value;
        }
        else if (!declared && member.value?.kind === "literal") {
            entry.value = member.value.value;
        }
        properties.push(entry);
        const value = values.get(member.name);
        if (!value) {
            entry.reason = declared
                ? "Declared without a value; the file has no variable."
                : `Inherited from ${entry.declaredBy}; ${block.type} does not declare it, so the file has no variable.`;
            continue;
        }
        if (!value.constant) {
            entry.status = "derived";
            entry.expression = expressionOf(declared ?? member) ?? value.scad;
            entry.reason = "The module computes the value; -D cannot change it.";
            continue;
        }
        const projection = section.projections.get(member.name);
        if (section.path === "leaf") {
            const feeds = section.feeds.get(member.name);
            if (!feeds) {
                entry.reason = "No NativeBlock setting reads it; the variable has no effect.";
                variables.push(...ownedVariables(member.name, value, projection, "property"));
                continue;
            }
            entry.feeds = feeds;
        }
        bind(entry, value, projection);
    }
    if (section.path === "leaf") {
        const propertyNames = new Set(properties.map((property) => property.name));
        for (const slot of section.slots) {
            if (slot.constant && !propertyNames.has(slot.name)) {
                variables.push(...ownedVariables(slot.name, slot, undefined, "native"));
            }
        }
    }
    const { configSet, profiles, profile, variable } = section.config;
    const config = { configSet, profiles: profiles.map(({ id, name }) => ({ id, name })), defaultProfile: profile, variable };
    return { version: 1, block: block.type, path: section.path, config, properties, variables };
}
function bind(entry, value, projection) {
    const binding = projection?.binding ?? (value.codec ? { kind: "direct", variable: value.name, codec: value.codec } : undefined);
    if (!binding) {
        entry.status = "unsupported";
        entry.reason = "The property type has no codec.";
        return;
    }
    if (bindingCodecs(binding).some(isRecursive)) {
        entry.status = "unsupported";
        entry.reason = "The property type refers to itself; the plan cannot carry its codec.";
        return;
    }
    entry.status = "bound";
    entry.binding = binding;
    const defaults = defaultsOf(value, projection);
    if (defaults) {
        entry.defaults = defaults;
    }
}
/** The top-level assignments the file writes for a value, as ScadValues. */
function defaultsOf(value, projection) {
    if (projection) {
        return Object.fromEntries(projection.fields.map((field) => [field.name, field.value]));
    }
    const literal = value.value ?? parseScadLiteral(value.scad);
    return literal === undefined ? undefined : { [value.name]: literal };
}
function ownedVariables(name, value, projection, source) {
    const defaults = defaultsOf(value, projection) ?? {};
    const names = projection ? bindingVariables(projection.binding) : [name];
    return names.flatMap((variable) => {
        const current = defaults[variable];
        return current === undefined ? [] : [{ name: variable, value: current, source }];
    });
}
function bindingCodecs(binding) {
    switch (binding.kind) {
        case "direct":
            return [binding.codec];
        case "typeSplit":
            return binding.fields.flatMap((field) => (field.codec ? [field.codec] : []));
        case "sentinelToggle":
            return [binding.sentinel, binding.value];
        case "axisVector":
        case "axisComponents":
            return [];
    }
}
function isRecursive(codec) {
    switch (codec.kind) {
        case "recursive":
            return true;
        case "union":
            return codec.alternatives.some(isRecursive);
        case "list":
            return isRecursive(codec.element);
        case "scalar":
            return (codec.fields ?? []).some((field) => isRecursive(field.codec));
    }
}
/** Nearest type in the base chain whose own members declare the property. */
function declaredBy(block, name, registry) {
    for (const fqn of baseTypeChain(block, registry)) {
        const definition = fqn === block.type ? block : registry.get(fqn)?.block;
        if (definition?.members.some((member) => member.kind === "property" && member.name === name)) {
            return fqn;
        }
    }
    return block.type;
}
function expressionOf(property) {
    return property.value?.kind === "expression" ? property.value.raw : undefined;
}
//# sourceMappingURL=bindings.js.map