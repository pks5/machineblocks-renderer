import { resolveEffectiveMembers } from "@blockml/framework";
import { loadConfigPrelude } from "./config-set.js";
import { compositionChildren } from "./composition.js";
import { formatCustomizer, formatHidden, projectionsOf, readCustomizerRules, } from "./customizer-rules.js";
import { CUSTOMIZER_RULE_INVALID, LEAF_VALUE_UNSUPPORTED, PROPERTY_CYCLE, errorOutput } from "./diagnostics.js";
import { lowerExpression, propertyTypesOf } from "./lower.js";
import { joinPosix, relativePosix, dirnamePosix } from "./paths.js";
import { hiddenCustomizer, moduleNameForManifestation } from "./naming.js";
import { orderByDependencies, referencedNames } from "./property-order.js";
import { parseScadLiteral } from "./scad-value.js";
import { compileCodec, encodeLiteral } from "./serialize.js";
import { withSourceMap } from "./source-map.js";
import { NATIVE_BLOCK_FQN, RENDER_TARGET_VERSION } from "./version.js";
const FIXED = ["size", "align", "offset", "direction"];
/** The leaf file and, on success, the section data it was written from. */
export function buildLeafFile(block, outputRelativePath, outputBasePath, mbLibPath, registry, sourceRoot, configSet) {
    const source = block.source ?? { file: "", line: 1, column: 1 };
    const child = singleNativeBlock(block);
    if (!child) {
        return failed(errorOutput(LEAF_VALUE_UNSUPPORTED, "A leaf block needs exactly one NativeBlock child.", source));
    }
    const properties = block.members.filter((member) => member.kind === "property");
    const nativeNames = nativeNamesOf(registry);
    const scope = { registry, properties: propertyTypesOf(properties), locals: new Set() };
    const slots = new Map();
    for (const property of properties) {
        if (!property.value) {
            continue;
        }
        if (property.value.kind !== "literal" && property.value.kind !== "expression") {
            return failed(errorOutput(LEAF_VALUE_UNSUPPORTED, `Property ${property.name} cannot be serialized.`, property.source ?? source));
        }
        const lowered = lowerValue(property.value, { typeFqn: property.typeFqn || undefined, type: property.type }, scope);
        if (!lowered.ok) {
            return failed(errorOutput(lowered.code, lowered.message, ("source" in property.value ? property.value.source : undefined) ?? source));
        }
        slots.set(property.name, {
            name: property.name,
            scad: lowered.scad,
            constant: lowered.constant,
            native: nativeNames.has(property.name),
            deps: !lowered.constant && property.value.kind === "expression" ? referencedNames(property.value.raw) : new Set(),
            type: property.type,
            codec: lowered.codec,
            value: lowered.value,
        });
    }
    const childScad = new Map();
    for (const [parameter, member] of Object.entries(child.memberValues)) {
        const parameterType = propertyOn(child.typeFqn, parameter, registry);
        const lowered = lowerValue(member, parameterType, scope);
        if (!lowered.ok) {
            return failed(errorOutput(lowered.code, lowered.message, ("source" in member ? member.source : undefined) ?? source));
        }
        childScad.set(parameter, lowered.scad);
        if (!slots.has(parameter) && lowered.constant) {
            slots.set(parameter, {
                name: parameter,
                scad: lowered.scad,
                constant: true,
                native: nativeNames.has(parameter),
                deps: new Set(),
                type: parameterType.type,
                codec: lowered.codec,
                value: lowered.value,
            });
        }
    }
    const outputDir = dirnamePosix(joinPosix(outputBasePath, outputRelativePath));
    const blockImport = relativePosix(outputDir, joinPosix(mbLibPath, "lib/block.scad"));
    const config = loadConfigPrelude(registry, configSet, outputRelativePath, outputBasePath, sourceRoot);
    if (!config.ok) {
        return failed(config.output);
    }
    const rules = readCustomizerRules(registry);
    if (!rules.ok) {
        return failed(errorOutput(CUSTOMIZER_RULE_INVALID, rules.message, source));
    }
    const projections = projectionsOf(block, rules.rules, registry);
    const filename = outputRelativePath.split("/").pop() ?? `${block.name}.scad`;
    const moduleName = moduleNameForManifestation(block.type);
    const ordered = orderByDependencies([...slots.values()]);
    if (!ordered.ok) {
        return failed(errorOutput(PROPERTY_CYCLE, `Properties of ${block.type} depend on each other: ${ordered.cycle.join(", ")}.`, source));
    }
    return {
        output: {
            files: withSourceMap(block, {
                path: outputRelativePath,
                content: fileText(block, filename, moduleName, blockImport, config.prelude, ordered.items, childScad, projections, registry),
            }),
        },
        section: {
            path: "leaf",
            slots: ordered.items,
            projections,
            feeds: nativeFeeds(child, ordered.items, childScad),
            config: config.prelude,
        },
    };
}
function failed(output) {
    return { output };
}
/** Which NativeBlock settings each slot reaches, following the mb_block settings of fileText. */
function nativeFeeds(child, slots, childScad) {
    const byName = new Map(slots.map((slot) => [slot.name, slot]));
    const feeds = new Map();
    for (const setting of blockSettingNames(childScad)) {
        const member = child.memberValues[setting];
        const roots = blockExpression(setting, childScad.get(setting), slots) === setting
            ? new Set([setting])
            : member?.kind === "expression"
                ? referencedNames(member.raw)
                : new Set();
        const pending = [...roots];
        const reached = new Set();
        while (pending.length > 0) {
            const name = pending.pop();
            const slot = name === undefined ? undefined : byName.get(name);
            if (!slot || reached.has(slot.name)) {
                continue;
            }
            reached.add(slot.name);
            pending.push(...slot.deps);
        }
        for (const name of reached) {
            feeds.set(name, [...(feeds.get(name) ?? []), setting]);
        }
    }
    return feeds;
}
function blockSettingNames(childScad) {
    const names = [...childScad.keys()];
    for (const name of FIXED) {
        if (!names.includes(name)) {
            names.push(name);
        }
    }
    return names;
}
function lowerValue(member, parameterType, scope) {
    if (!member) {
        return { ok: false, code: LEAF_VALUE_UNSUPPORTED, message: "Missing value." };
    }
    if (member.kind === "expression") {
        const lowered = lowerExpression(member.raw, { ...scope, typeFqn: parameterType.typeFqn, type: parameterType.type });
        if (!lowered.ok) {
            return lowered;
        }
        const codec = compileCodec({ registry: scope.registry, typeFqn: parameterType.typeFqn, type: parameterType.type });
        return { ...lowered, codec, value: lowered.constant ? parseScadLiteral(lowered.scad) : undefined };
    }
    if (member.kind !== "literal") {
        return { ok: false, code: LEAF_VALUE_UNSUPPORTED, message: "Value cannot be lowered." };
    }
    const encoded = encodeLiteral(member, { registry: scope.registry, typeFqn: parameterType.typeFqn ?? member.typeFqn, type: parameterType.type });
    if (!encoded.ok) {
        return { ok: false, code: LEAF_VALUE_UNSUPPORTED, message: "Parameter cannot be serialized." };
    }
    return { ok: true, scad: encoded.scad, constant: true, codec: encoded.codec, value: encoded.value };
}
function singleNativeBlock(block) {
    const children = compositionChildren(block, "parts");
    const only = children.length === 1 ? children[0] : undefined;
    if (!only || only.kind !== "blockInstance" || only.instance.typeFqn !== NATIVE_BLOCK_FQN) {
        return undefined;
    }
    return only.instance;
}
function propertyOn(typeFqn, name, registry) {
    const definition = registry.get(typeFqn)?.block;
    if (!definition) {
        return {};
    }
    const property = resolveEffectiveMembers(definition, registry).find((member) => member.kind === "property" && member.name === name);
    if (!property || property.kind !== "property") {
        return {};
    }
    return { typeFqn: property.typeFqn || undefined, type: property.type };
}
function nativeNamesOf(registry) {
    const names = new Set();
    for (const member of registry.get(NATIVE_BLOCK_FQN)?.block.members ?? []) {
        if (member.kind === "property") {
            names.add(member.name);
        }
    }
    return names;
}
function fileText(block, filename, moduleName, blockImport, config, slots, childScad, projections, registry) {
    const exposed = slots.filter((slot) => slot.constant);
    const geometry = formatCustomizer(exposed.map((slot) => ({ name: slot.name, scad: slot.scad, projection: projections.get(slot.name), type: slot.type })), registry);
    const customizer = [config.dropdown, geometry].filter((part) => part.length > 0).join("\n\n");
    const passed = exposed.map((slot) => `        ["${slot.name}", ${projections.get(slot.name)?.hiddenName ?? slot.name}]`).join(",\n");
    const settingsBody = exposed.length === 0 ? "" : `\n${passed}\n    `;
    const getterNames = new Set(slots.map((slot) => slot.name));
    const getters = [
        ...slots.map((slot) => getterLine(slot)),
        ...FIXED.filter((name) => !getterNames.has(name)).map((name) => `    ${name} = mb_param_${name}(config, settings);`),
    ].join("\n");
    const blockSettings = blockSettingNames(childScad)
        .map((name) => `            ["${name}", ${blockExpression(name, childScad.get(name), slots)}]`)
        .join(",\n");
    return `/**
 * MachineBlocks.com Block File
 *
 * Name: ${block.name}
 * Filename: ${filename}
 * Package: ${block.type}
 * Generated by: machineblocks-render-target (${RENDER_TARGET_VERSION})
 */

/* Imports */
use <${blockImport}>;
${config.useLine}

/* Customization */
${customizer}

/* [Hidden] */
${formatHidden(config.hidden, [...projections.values()])}

/* Main Module Call */
${moduleName}(
    config = ${hiddenCustomizer("config")},
    settings = [${settingsBody}]
);

/* Main Module Definition */
module ${moduleName}(config = undef, settings = undef) {
${getters}
    mb_block(
        config = config,
        settings = [
${blockSettings}
        ]
    );
}

/* Optional Sub Modules */
/* Optional Helper Modules */
/* Optional Global Functions */
`;
}
function blockExpression(name, child, slots) {
    if (child === undefined) {
        return name;
    }
    const slot = slots.find((entry) => entry.name === name);
    if (slot && (child === name || slot.scad === child)) {
        return name;
    }
    return child;
}
/** A derived property is computed in the module; an instance setting still overrides it. */
function getterLine(slot) {
    const fallback = `, ${slot.scad}`;
    if (slot.native) {
        return `    ${slot.name} = mb_param_${slot.name}(config, settings${fallback});`;
    }
    return `    ${slot.name} = mb_param(config, settings, "${slot.name}"${fallback});`;
}
//# sourceMappingURL=leaf.js.map