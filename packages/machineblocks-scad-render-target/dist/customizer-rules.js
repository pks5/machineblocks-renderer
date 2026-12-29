import { resolveEffectiveMembers } from "@blockml/framework";
import { encodeBinding, } from "./binding.js";
import { compositionChildren } from "./composition.js";
import { hiddenCustomizer } from "./naming.js";
import { formatScad, parseScadLiteral } from "./scad-value.js";
import { compileCodec, enumDropdown, enumOptions, isIdentifier, structFieldCodec, structPropertyNames } from "./serialize.js";
export const CUSTOMIZER_RULES_FQN = "com.machineblocks.bml.target.scad.CustomizerRules";
export const SENTINEL_TOGGLE_FQN = "com.machineblocks.bml.target.scad.SentinelToggle";
export const AXIS_VECTOR_FQN = "com.machineblocks.bml.target.scad.AxisVector";
export const AXIS_COMPONENTS_FQN = "com.machineblocks.bml.target.scad.AxisComponents";
export const TYPE_SPLIT_FQN = "com.machineblocks.bml.target.scad.TypeSplit";
const BOOLEAN_TYPE = "org.blockml.bml.type.Boolean";
const ENUM_MARKER = "enum";
const AXIS_FIELDS = {
    "com.machineblocks.bml.type.AxisXY": ["x", "y"],
    "com.machineblocks.bml.type.AxisXYZ": ["x", "y", "z"],
};
const NUMBER_TYPES = new Set([
    "org.blockml.bml.type.Decimal",
    "org.blockml.bml.type.Integer",
]);
/** Value arms a sentinel toggle can show as one customizer field. */
const VALUE_KINDS = {
    "org.blockml.bml.type.Decimal": "number",
    "org.blockml.bml.type.Integer": "number",
    "org.blockml.bml.type.Text": "string",
    "org.blockml.bml.type.FilePath": "string",
    "org.blockml.bml.type.Boolean": "boolean",
};
export function readCustomizerRules(registry) {
    const document = registry.get(CUSTOMIZER_RULES_FQN);
    if (!document) {
        return { ok: true, rules: { splits: [], axes: [], components: [], sentinels: [] } };
    }
    const splits = [];
    for (const child of compositionChildren(document.block, "splits", registry)) {
        if (child.kind !== "blockInstance" || child.instance.typeFqn !== TYPE_SPLIT_FQN) {
            return { ok: false, message: "CustomizerRules.splits contains a value that is not a TypeSplit." };
        }
        const rule = splitRuleOf(child.instance, registry);
        if (!rule.ok) {
            return rule;
        }
        splits.push(rule.rule);
    }
    const axes = [];
    for (const child of compositionChildren(document.block, "axes", registry)) {
        if (child.kind !== "blockInstance" || child.instance.typeFqn !== AXIS_VECTOR_FQN) {
            return { ok: false, message: "CustomizerRules.axes contains a value that is not an AxisVector." };
        }
        const rule = axisRuleOf(child.instance);
        if (!rule.ok) {
            return rule;
        }
        axes.push(rule.rule);
    }
    const components = [];
    for (const child of compositionChildren(document.block, "components", registry)) {
        if (child.kind !== "blockInstance" || child.instance.typeFqn !== AXIS_COMPONENTS_FQN) {
            return { ok: false, message: "CustomizerRules.components contains a value that is not an AxisComponents." };
        }
        const rule = componentRuleOf(child.instance);
        if (!rule.ok) {
            return rule;
        }
        components.push(rule.rule);
    }
    const sentinels = [];
    for (const child of compositionChildren(document.block, "rules", registry)) {
        if (child.kind !== "blockInstance" || child.instance.typeFqn !== SENTINEL_TOGGLE_FQN) {
            return { ok: false, message: "CustomizerRules.rules contains a value that is not a SentinelToggle." };
        }
        const rule = ruleOf(child.instance, registry);
        if (!rule.ok) {
            return rule;
        }
        sentinels.push(rule.rule);
    }
    return { ok: true, rules: { splits, axes, components, sentinels } };
}
/**
 * Projection of one property, chosen by its type and checked against its default
 * value. The writer prints the fields; a binding plan carries the binding.
 */
export function projectCustomizer(input) {
    const split = typeSplitBinding(input.name, input.type, input.registry, input.rules.splits, input.names);
    const splitProjection = split ? projected(split, input.value) : undefined;
    if (splitProjection) {
        return splitProjection;
    }
    const alternatives = namedPair(input.type);
    if (!alternatives) {
        return undefined;
    }
    const axis = axisVectorBinding(input.name, alternatives, input.rules.axes);
    const axisProjection = axis ? projected(axis, input.value) : undefined;
    if (axisProjection) {
        return axisProjection;
    }
    const components = componentsBinding(input.name, alternatives, input.rules.components, input.names, input.registry);
    if (components.matched) {
        return components.binding ? projected(components.binding, input.value) : undefined;
    }
    for (const rule of input.rules.sentinels) {
        const sentinel = alternatives.find((alternative) => alternative.fqn === rule.sentinel);
        const valueArm = alternatives.find((alternative) => alternative.fqn === rule.valueType);
        const kind = VALUE_KINDS[rule.valueType];
        if (!sentinel || !valueArm || sentinel === valueArm || !kind) {
            continue;
        }
        const binding = sentinelBinding(input.name, rule, kind, valueArm, input.names, input.registry);
        return binding ? projected(binding, input.value) : undefined;
    }
    return undefined;
}
function projected(binding, value) {
    const encoded = encodeBinding(binding, value);
    if (!encoded.ok) {
        return undefined;
    }
    const fields = encoded.assignments.map((assignment) => {
        const field = { name: assignment.variable, value: assignment.value, scad: formatScad(assignment.value) };
        if (binding.kind === "typeSplit") {
            const description = binding.fields.find((candidate) => candidate.variable === assignment.variable)?.description;
            if (description) {
                field.description = description;
            }
            field.hint = binding.range;
        }
        return field;
    });
    switch (binding.kind) {
        case "typeSplit":
            return {
                binding,
                fields,
                hiddenName: binding.hidden,
                expression: `[${binding.fields.map((field) => field.variable).join(", ")}]`,
                group: binding.group,
            };
        case "axisComponents":
            return {
                binding,
                fields,
                hiddenName: binding.hidden,
                expression: `[${binding.fields.map((field) => field.variable).join(", ")}]`,
            };
        case "sentinelToggle": {
            const sentinel = formatScad(binding.sentinelValue);
            const whenChecked = binding.checkboxSelects === "sentinel" ? sentinel : binding.variable;
            const whenCleared = binding.checkboxSelects === "sentinel" ? binding.variable : sentinel;
            return {
                binding,
                fields,
                hiddenName: binding.hidden,
                expression: `${binding.checkbox} ? ${whenChecked} : ${whenCleared}`,
            };
        }
        case "axisVector":
            return { binding, fields };
    }
}
export function formatHidden(configAssignment, projections) {
    const lines = projections.flatMap((projection) => projection.hiddenName !== undefined && projection.expression !== undefined
        ? [`${projection.hiddenName} = ${projection.expression};`]
        : []);
    return lines.length === 0 ? configAssignment : `${configAssignment}\n${lines.join("\n")}`;
}
export function customizerText(name, scad, projection, type, registry) {
    if (!projection) {
        return assignment(name, scad, enumDropdown(type, scad, registry));
    }
    return projection.fields.map((field) => fieldText(field, type, registry)).join("\n");
}
/** Ungrouped parameters stay in order. Grouped projections follow, each in its own tab. */
export function formatCustomizer(entries, registry) {
    const plain = [];
    const groups = [];
    for (const entry of entries) {
        const text = customizerText(entry.name, entry.scad, entry.projection, entry.type, registry);
        const group = entry.projection?.group;
        if (!group) {
            plain.push(text);
            continue;
        }
        const existing = groups.find((item) => item.name === group);
        if (existing) {
            existing.lines.push(text);
        }
        else {
            groups.push({ name: group, lines: [text] });
        }
    }
    const sections = [];
    if (plain.length > 0) {
        sections.push(plain.join("\n"));
    }
    for (const group of groups) {
        sections.push(`/* [${group.name}] */\n${group.lines.join("\n")}`);
    }
    return sections.join("\n\n");
}
function fieldText(field, type, registry) {
    const hint = field.hint ?? enumDropdown(type, field.scad, registry);
    const suffix = hint ? ` // ${hint}` : "";
    const line = `${field.name} = ${field.scad};${suffix}`;
    return field.description ? `// ${field.description}\n${line}` : line;
}
function assignment(name, scad, hint) {
    return hint ? `${name} = ${scad}; // ${hint}` : `${name} = ${scad};`;
}
function typeSplitBinding(name, type, registry, rules, names) {
    if (type?.kind !== "named") {
        return undefined;
    }
    const rule = rules.find((candidate) => candidate.type === type.fqn);
    if (!rule) {
        return undefined;
    }
    const declared = structPropertyNames(rule.type, registry);
    if (!declared || declared.length === 0 || declared.length !== rule.descriptions.length) {
        return undefined;
    }
    const fields = [];
    for (let index = 0; index < declared.length; index += 1) {
        const field = declared[index];
        const description = rule.descriptions[index];
        if (!field || !description) {
            return undefined;
        }
        const variable = `${name}${index}`;
        if (!isIdentifier(variable) || names.has(variable) || fields.some((entry) => entry.variable === variable)) {
            return undefined;
        }
        fields.push({ variable, field, description, codec: structFieldCodec(rule.type, field, registry) });
    }
    const hidden = hiddenCustomizer(name);
    if (!isIdentifier(hidden) || names.has(hidden)) {
        return undefined;
    }
    return { kind: "typeSplit", type: rule.type, group: rule.group, range: rule.range, hidden, fields };
}
function splitRuleOf(instance, registry) {
    const id = literalString(instance.id) ?? instance.typeFqn;
    const type = literalString(instance.memberValues.type);
    const group = literalString(instance.memberValues.group);
    const range = literalString(instance.memberValues.range);
    const labels = descriptionLines(literalString(instance.memberValues.descriptions));
    if (!type || !group || !range || labels.length === 0) {
        return { ok: false, message: `TypeSplit ${id} is missing a field.` };
    }
    if (group.includes("]") || group.includes("\n")) {
        return { ok: false, message: `TypeSplit ${id} group cannot contain a bracket or a newline.` };
    }
    const declared = structPropertyNames(type, registry);
    if (declared && declared.length !== labels.length) {
        return {
            ok: false,
            message: `TypeSplit ${id} has ${labels.length} descriptions and ${type} has ${declared.length} properties.`,
        };
    }
    return { ok: true, rule: { id, type, group, range, descriptions: labels } };
}
function descriptionLines(value) {
    if (!value) {
        return [];
    }
    return value
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
}
/** matched is true once a rule fits the type; the binding is then the only candidate. */
function componentsBinding(name, alternatives, rules, names, registry) {
    for (const rule of rules) {
        const valueFqn = componentType(alternatives, rule, registry);
        if (!valueFqn) {
            continue;
        }
        const fields = [];
        for (const axis of rule.fields) {
            const variable = `${name}${axisSuffix(axis)}`;
            if (!isIdentifier(variable) || names.has(variable) || fields.some((entry) => entry.variable === variable)) {
                return { matched: true };
            }
            fields.push({ variable, field: axis });
        }
        const hidden = hiddenCustomizer(name);
        if (!isIdentifier(hidden) || names.has(hidden)) {
            return { matched: true };
        }
        const binding = rule.valueType === ENUM_MARKER
            ? { kind: "axisComponents", element: "enum", options: enumOptions(valueFqn, registry) ?? [], hidden, fields }
            : { kind: "axisComponents", element: "boolean", hidden, fields };
        return { matched: true, binding };
    }
    return { matched: false };
}
function componentType(alternatives, rule, registry) {
    const axis = alternatives.find((alternative) => alternative.fqn === rule.axis);
    const argument = axis?.typeArguments?.[0];
    if (!axis || argument?.kind !== "named") {
        return undefined;
    }
    const valueFqn = rule.valueType === ENUM_MARKER ? argument.fqn : rule.valueType;
    const scalar = alternatives.find((alternative) => alternative !== axis && alternative.fqn === valueFqn);
    if (!scalar || argument.fqn !== valueFqn) {
        return undefined;
    }
    if (rule.valueType === ENUM_MARKER && !enumOptions(valueFqn, registry)?.length) {
        return undefined;
    }
    return valueFqn;
}
function axisShape(alternatives, rule) {
    const scalar = alternatives.find((alternative) => alternative.fqn === rule.valueType);
    const axis = alternatives.find((alternative) => alternative.fqn === rule.axis);
    if (!scalar || !axis || scalar === axis) {
        return false;
    }
    const argument = axis.typeArguments?.[0];
    return argument?.kind === "named" && argument.fqn === rule.valueType;
}
function axisSuffix(field) {
    return field.length === 0 ? field : `${field[0]?.toUpperCase() ?? ""}${field.slice(1)}`;
}
function componentRuleOf(instance) {
    const id = literalString(instance.id) ?? instance.typeFqn;
    const valueType = literalString(instance.memberValues.valueType);
    const axis = literalString(instance.memberValues.axis);
    const fields = axis ? AXIS_FIELDS[axis] : undefined;
    if (!valueType || !axis) {
        return { ok: false, message: `AxisComponents ${id} is missing a field.` };
    }
    if (valueType !== BOOLEAN_TYPE && valueType !== ENUM_MARKER) {
        return { ok: false, message: `AxisComponents ${id} value type ${valueType} is not Boolean or enum.` };
    }
    if (!fields) {
        return { ok: false, message: `AxisComponents ${id} axis ${axis} is not AxisXY or AxisXYZ.` };
    }
    return { ok: true, rule: { id, valueType, axis, fields } };
}
function axisVectorBinding(name, alternatives, rules) {
    const rule = rules.find((candidate) => axisShape(alternatives, candidate));
    return rule ? { kind: "axisVector", variable: name, axes: [...rule.fields] } : undefined;
}
function sentinelBinding(name, rule, valueKind, valueArm, names, registry) {
    const checkbox = `${name}${rule.checkboxSuffix}`;
    const hidden = hiddenCustomizer(`${name}Resolved`);
    if (!isIdentifier(checkbox) || !isIdentifier(hidden) || names.has(checkbox) || names.has(hidden)) {
        return undefined;
    }
    return {
        kind: "sentinelToggle",
        checkbox,
        variable: name,
        hidden,
        checkboxSelects: rule.checkboxSelects,
        sentinelType: rule.sentinel,
        sentinel: rule.sentinelCodec,
        sentinelValue: rule.sentinelValue,
        valueType: rule.valueType,
        valueKind,
        value: namedCodec(valueArm.fqn, registry),
        inactiveDefault: rule.inactiveDefault,
    };
}
function axisRuleOf(instance) {
    const id = literalString(instance.id) ?? instance.typeFqn;
    const valueType = literalString(instance.memberValues.valueType);
    const axis = literalString(instance.memberValues.axis);
    const fields = axis ? AXIS_FIELDS[axis] : undefined;
    if (!valueType || !axis) {
        return { ok: false, message: `AxisVector ${id} is missing a field.` };
    }
    if (!NUMBER_TYPES.has(valueType)) {
        return { ok: false, message: `AxisVector ${id} value type ${valueType} is not a number.` };
    }
    if (!fields) {
        return { ok: false, message: `AxisVector ${id} axis ${axis} is not AxisXY or AxisXYZ.` };
    }
    return { ok: true, rule: { id, valueType, axis, fields } };
}
function ruleOf(instance, registry) {
    const id = literalString(instance.id) ?? instance.typeFqn;
    const sentinel = literalString(instance.memberValues.sentinel);
    const valueType = literalString(instance.memberValues.valueType);
    const checkboxSelects = literalString(instance.memberValues.checkboxSelects);
    const checkboxSuffix = literalString(instance.memberValues.checkboxSuffix);
    const inactiveText = scadLiteral(instance.memberValues.inactiveDefault);
    if (!sentinel || !valueType || !checkboxSuffix || inactiveText === undefined) {
        return { ok: false, message: `SentinelToggle ${id} is missing a field.` };
    }
    if (checkboxSelects !== "sentinel" && checkboxSelects !== "value") {
        return { ok: false, message: `SentinelToggle ${id} checkboxSelects must be sentinel or value.` };
    }
    if (!VALUE_KINDS[valueType]) {
        return { ok: false, message: `SentinelToggle ${id} value type ${valueType} is not a flat customizer field.` };
    }
    const inactiveDefault = parseScadLiteral(inactiveText);
    if (inactiveDefault === undefined) {
        return { ok: false, message: `SentinelToggle ${id} inactiveDefault ${inactiveText} is not a SCAD literal.` };
    }
    const sentinelCodec = namedCodec(sentinel, registry);
    const sentinelValue = sentinelLiteral(sentinel, sentinelCodec, registry);
    if (sentinelValue === undefined) {
        return { ok: false, message: `SentinelToggle ${id} cannot serialize ${sentinel}.` };
    }
    return {
        ok: true,
        rule: { id, sentinel, valueType, checkboxSelects, checkboxSuffix, inactiveDefault, sentinelCodec, sentinelValue },
    };
}
function namedCodec(fqn, registry) {
    return compileCodec({ registry, typeFqn: fqn, type: { kind: "named", fqn } });
}
/** The constant's own value, written with the constant type. */
function sentinelLiteral(fqn, codec, registry) {
    const block = registry.get(fqn)?.block;
    if (!block) {
        return undefined;
    }
    const property = resolveEffectiveMembers(block, registry).find((member) => member.kind === "property" && member.name === "value");
    if (!property || property.kind !== "property" || property.value?.kind !== "literal") {
        return undefined;
    }
    return encodedValue(codec, property.value.value);
}
function encodedValue(codec, value) {
    const encoded = encodeBinding({ kind: "direct", variable: "value", codec }, value);
    return encoded.ok ? encoded.assignments[0]?.value : undefined;
}
function namedPair(type) {
    if (type?.kind !== "union" || type.alternatives.length !== 2) {
        return undefined;
    }
    const named = type.alternatives.filter((alternative) => alternative.kind === "named");
    return named.length === 2 ? named : undefined;
}
function scadLiteral(value) {
    if (!value || value.kind !== "literal") {
        return undefined;
    }
    if (typeof value.value === "string") {
        return value.value;
    }
    if (typeof value.value === "number" || typeof value.value === "boolean") {
        return String(value.value);
    }
    return undefined;
}
function literalString(value) {
    if (!value || value.kind !== "literal" || typeof value.value !== "string") {
        return undefined;
    }
    return value.value;
}
export function projectionsOf(block, rules, registry) {
    const names = new Set(block.members.flatMap((member) => (member.kind === "property" ? [member.name] : [])));
    const projections = new Map();
    for (const member of block.members) {
        if (member.kind !== "property" || !member.type || member.value?.kind !== "literal") {
            continue;
        }
        const projection = projectCustomizer({
            name: member.name,
            type: member.type,
            value: member.value.value,
            registry,
            rules,
            names,
        });
        if (projection) {
            projections.set(member.name, projection);
        }
    }
    return projections;
}
//# sourceMappingURL=customizer-rules.js.map