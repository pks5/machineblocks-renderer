import { collectBaseTypeChain, resolveEffectiveMembers } from "@blockml/framework";
import { compositionChildren } from "./composition.js";
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
const ENUM_TYPE = "org.blockml.bml.type.EnumType";
const COLOR_TYPE = "org.blockml.bml.type.Color";
const AUTO_TYPE = "com.machineblocks.bml.type.Auto";
const AXIS_XY = "com.machineblocks.bml.type.AxisXY";
const AXIS_XYZ = "com.machineblocks.bml.type.AxisXYZ";
const SIZE_XYZ = "com.machineblocks.bml.type.SizeXYZ";
const OFFSET_XYZ = "com.machineblocks.bml.type.OffsetXYZ";
const ROTATION_XYZ = "com.machineblocks.bml.type.RotationXYZ";
const FACE_MAP_XY = "com.machineblocks.bml.type.FaceMapXY";
const FACE_MAP_XYZ = "com.machineblocks.bml.type.FaceMapXYZ";
const WALL_GAP = "com.machineblocks.bml.type.WallGap";
const SELECTIVE_GRID = "com.machineblocks.bml.type.SelectiveGrid";
const NUMBER_TYPE = "org.blockml.bml.type.Number";
const BOOLEAN_TYPE = "org.blockml.bml.type.Boolean";
/**
 * Constant(Boolean) singletons. A boolean value only matches its own constant; other
 * values pass through because a literal's own typeFqn may name the first union arm.
 */
const BOOLEAN_CONSTANTS = {
    "org.blockml.bml.type.Boolean.True": true,
    "org.blockml.bml.type.Boolean.False": false,
};
const NUMBER_TYPES = new Set([
    NUMBER_TYPE,
    "org.blockml.bml.type.Decimal",
    "org.blockml.bml.type.Integer",
    "org.blockml.bml.type.Float",
]);
const NUMERIC_TEXT = /^-?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;
const TRIPLE = ["x", "y", "z"];
const FACE4 = ["xNeg", "xPos", "yNeg", "yPos"];
const FACE6 = ["xNeg", "xPos", "yNeg", "yPos", "zNeg", "zPos"];
const FACE_TOKEN = {
    xNeg: "x-",
    xPos: "x+",
    yNeg: "y-",
    yPos: "y+",
    zNeg: "z-",
    zPos: "z+",
};
export function isIdentifier(raw) {
    return IDENTIFIER.test(raw.trim());
}
export function scadString(value) {
    return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}
/** Customizer JSON stores every value as a string. Strings stay unquoted. */
export function presetParameterValue(value, options) {
    const scad = serializeLiteral(value, options);
    if (scad === undefined) {
        return undefined;
    }
    if (scad.startsWith('"') && scad.endsWith('"')) {
        return scad.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
    }
    return scad;
}
export function serializeLiteral(value, options) {
    const outcome = serializeTyped(value.value, {
        registry: options?.registry,
        typeFqn: options?.typeFqn ?? value.typeFqn,
        type: options?.type,
    });
    return outcome.ok ? outcome.scad : undefined;
}
export function serializeTyped(value, options = {}) {
    return writeValue(value, options.type, options.typeFqn, options.registry);
}
/** Property names of a struct, in declaration order. Undefined when the type is absent. */
export function structPropertyNames(fqn, registry) {
    return declaredFields(fqn, registry);
}
/** Declared type of a struct property, with generic parameters substituted. */
export function structFieldType(ownerFqn, field, registry) {
    return fieldTypeOf(ownerFqn, field, registry);
}
/** Serialize one struct property the same way the struct writer does. */
export function serializeStructProperty(value, field, ownerFqn, registry) {
    if (!(field in value)) {
        return { ok: false, message: `Struct is missing ${field}.` };
    }
    const fieldType = fieldTypeOf(ownerFqn, field, registry);
    return writeValue(value[field], fieldType?.type, fieldType?.typeFqn, registry);
}
function writeValue(value, type, typeFqn, registry) {
    const described = describe(type, typeFqn);
    if (described.kind === "union") {
        let failure = { ok: false, message: "Value matches no alternative of the union." };
        for (const alternative of described.alternatives) {
            const attempt = writeValue(value, alternative, undefined, registry);
            if (attempt.ok) {
                return attempt;
            }
            failure = attempt;
        }
        return failure;
    }
    if (described.list) {
        if (!Array.isArray(value)) {
            return { ok: false, message: "A list value must be an array." };
        }
        const items = [];
        for (const item of value) {
            const written = writeValue(item, described.element, described.elementFqn, registry);
            if (!written.ok) {
                return written;
            }
            items.push(written.scad);
        }
        return { ok: true, scad: `[${items.join(", ")}]` };
    }
    return writeScalar(value, described.fqn, registry);
}
function describe(type, typeFqn) {
    if (type?.kind === "union") {
        return { kind: "union", list: false, alternatives: type.alternatives };
    }
    if (type?.kind === "grouped") {
        const inner = describe(type.expression, typeFqn);
        return { ...inner, list: inner.list || type.multiplicity !== undefined };
    }
    if (type?.kind === "named") {
        return {
            kind: "named",
            fqn: type.fqn,
            list: type.multiplicity !== undefined,
            element: type.multiplicity ? { kind: "named", fqn: type.fqn, ...(type.typeArguments ? { typeArguments: type.typeArguments } : {}) } : undefined,
            elementFqn: type.fqn,
            alternatives: [],
        };
    }
    const fqn = bareFqn(typeFqn);
    const list = typeFqn?.includes("[") === true;
    return { kind: "named", fqn, list, elementFqn: fqn, alternatives: [] };
}
function bareFqn(typeFqn) {
    if (!typeFqn) {
        return undefined;
    }
    const trimmed = typeFqn.trim();
    if (!trimmed) {
        return undefined;
    }
    const head = trimmed.split("(")[0]?.replace(/\[\]/g, "").trim();
    return head || undefined;
}
function writeScalar(value, fqn, registry) {
    const flag = value === "true" || value === true ? true : value === "false" || value === false ? false : undefined;
    const pinned = fqn ? BOOLEAN_CONSTANTS[fqn] : undefined;
    if (flag !== undefined && pinned !== undefined) {
        return flag === pinned ? { ok: true, scad: String(flag) } : { ok: false, message: `${fqn} only accepts ${String(pinned)}.` };
    }
    if (flag !== undefined && fqn === BOOLEAN_TYPE) {
        return { ok: true, scad: String(flag) };
    }
    if (typeof value === "boolean" || typeof value === "number") {
        return { ok: true, scad: String(value) };
    }
    if (typeof value === "string") {
        return writeString(value, fqn, registry);
    }
    if (Array.isArray(value)) {
        const items = [];
        for (const item of value) {
            const written = writeScalar(item, undefined, registry);
            if (!written.ok) {
                return written;
            }
            items.push(written.scad);
        }
        return { ok: true, scad: `[${items.join(", ")}]` };
    }
    if (!isRecord(value)) {
        return { ok: false, message: "Value cannot be serialized." };
    }
    return writeStruct(value, fqn, registry);
}
function writeString(value, fqn, registry) {
    if (fqn === AUTO_TYPE) {
        return value === "Auto" || value === "auto"
            ? { ok: true, scad: scadString("auto") }
            : { ok: false, message: `Auto does not accept ${value}.` };
    }
    if (fqn && isEnum(fqn, registry)) {
        const token = enumToken(fqn, value, registry);
        if (!token) {
            return { ok: false, message: `Unknown enum member ${value} on ${fqn}.` };
        }
        return { ok: true, scad: scadString(token) };
    }
    if (fqn === COLOR_TYPE || isColor(fqn, registry)) {
        return { ok: true, scad: scadString(value) };
    }
    if (isNumber(fqn, registry)) {
        return NUMERIC_TEXT.test(value.trim())
            ? { ok: true, scad: String(Number(value)) }
            : { ok: false, message: `${value} is not a number.` };
    }
    return { ok: true, scad: scadString(value) };
}
function isNumber(fqn, registry) {
    if (!fqn) {
        return false;
    }
    if (NUMBER_TYPES.has(fqn)) {
        return true;
    }
    const block = registry?.get(fqn)?.block;
    if (!block || !registry) {
        return false;
    }
    return collectBaseTypeChain(block, registry).some((entry) => entry.type === NUMBER_TYPE);
}
function writeStruct(value, fqn, registry) {
    const head = resolvedHead(fqn, registry);
    if (head === WALL_GAP || isWallGap(fqn, registry)) {
        return writeWallGap(value, registry);
    }
    if (head === SELECTIVE_GRID) {
        return writeSelectiveGrid(value, registry);
    }
    if (head === FACE_MAP_XY) {
        return writeFace4(value, registry);
    }
    if (head === FACE_MAP_XYZ) {
        return writeFace6(value, registry);
    }
    if (head === AXIS_XYZ) {
        return writeAxisXYZ(value, registry);
    }
    if (head === AXIS_XY || head === SIZE_XYZ || head === OFFSET_XYZ || head === ROTATION_XYZ) {
        const fields = head === AXIS_XY ? ["x", "y"] : TRIPLE;
        return writeFields(value, [...fields], undefined, registry);
    }
    if (fqn === COLOR_TYPE || isColor(fqn, registry)) {
        const hex = value.hex;
        if (typeof hex === "string") {
            return { ok: true, scad: scadString(hex) };
        }
    }
    const declared = declaredFields(fqn, registry);
    if (declared && declared.length > 0) {
        const last = Math.max(0, ...declared.map((field, index) => (field in value ? index : -1)));
        return writeFields(value, declared.slice(0, last + 1), fqn, registry);
    }
    if (hasTriple(value)) {
        return writeFields(value, [...TRIPLE], undefined, registry);
    }
    return { ok: false, message: `Struct ${fqn ?? "value"} cannot be serialized.` };
}
function writeFields(value, fields, ownerFqn, registry) {
    const parts = [];
    for (const field of fields) {
        if (!(field in value)) {
            return { ok: false, message: `Struct is missing ${field}.` };
        }
        const fieldType = ownerFqn ? fieldTypeOf(ownerFqn, field, registry) : undefined;
        const written = writeValue(value[field], fieldType?.type, fieldType?.typeFqn, registry);
        if (!written.ok) {
            return written;
        }
        parts.push(written.scad);
    }
    return { ok: true, scad: `[${parts.join(", ")}]` };
}
function writeAxisXYZ(value, registry) {
    const parts = [];
    for (const field of TRIPLE) {
        if (!(field in value)) {
            return { ok: false, message: `AxisXYZ is missing ${field}.` };
        }
        const written = writeValue(value[field], undefined, undefined, registry);
        if (!written.ok) {
            return written;
        }
        parts.push(written);
    }
    const [x, y, z] = parts;
    if (!x || !y || !z) {
        return { ok: false, message: "AxisXYZ is missing a component." };
    }
    if (x.scad === y.scad && y.scad === z.scad) {
        return x;
    }
    if (x.scad === y.scad) {
        return { ok: true, scad: `[${x.scad}, ${z.scad}]` };
    }
    return { ok: true, scad: `[${x.scad}, ${y.scad}, ${z.scad}]` };
}
function writeFace4(value, registry) {
    const written = faceParts(value, FACE4, registry);
    if (!written.ok) {
        return written;
    }
    const [xNeg, xPos, yNeg, yPos] = written.parts;
    if (!xNeg || !xPos || !yNeg || !yPos) {
        return { ok: false, message: "FaceMapXY is missing a face." };
    }
    if (xNeg === xPos && yNeg === yPos && xNeg === yNeg) {
        return { ok: true, scad: xNeg };
    }
    if (xNeg === xPos && yNeg === yPos) {
        return { ok: true, scad: `[${xNeg}, ${yNeg}]` };
    }
    return { ok: true, scad: `[${xNeg}, ${xPos}, ${yNeg}, ${yPos}]` };
}
function writeFace6(value, registry) {
    const extra = Object.keys(value).filter((key) => !FACE6.includes(key));
    const missing = FACE6.filter((key) => !(key in value));
    if (extra.length > 0 || missing.length > 0) {
        return writeFacePairs(value, registry);
    }
    const written = faceParts(value, FACE6, registry);
    if (!written.ok) {
        return written;
    }
    return { ok: true, scad: `[${written.parts.join(", ")}]` };
}
function writeFacePairs(value, registry) {
    const pairs = [];
    for (const [key, raw] of Object.entries(value)) {
        const token = FACE_TOKEN[key] ?? key;
        const written = writeValue(raw, undefined, undefined, registry);
        if (!written.ok) {
            return written;
        }
        pairs.push(`[${scadString(token)}, ${written.scad}]`);
    }
    return { ok: true, scad: `[${pairs.join(", ")}]` };
}
function faceParts(value, fields, registry) {
    const parts = [];
    for (const field of fields) {
        if (!(field in value)) {
            return { ok: false, message: `Face map is missing ${field}.` };
        }
        const written = writeValue(value[field], undefined, undefined, registry);
        if (!written.ok) {
            return written;
        }
        parts.push(written.scad);
    }
    return { ok: true, parts };
}
function writeWallGap(value, registry) {
    if (!("face" in value)) {
        return { ok: false, message: "WallGap is missing face." };
    }
    const faceType = isEnum("com.machineblocks.bml.type.FaceAxisXY", registry)
        ? "com.machineblocks.bml.type.FaceAxisXY"
        : undefined;
    const face = writeValue(value.face, undefined, faceType, registry);
    if (!face.ok) {
        return face;
    }
    return finishWallGap(face.scad, value, registry);
}
function finishWallGap(face, value, registry) {
    const lenRaw = value.len ?? value.length;
    const posRaw = value.pos ?? value.position;
    const lenIsFull = lenRaw === "full" || lenRaw === "Full" || lenRaw === undefined;
    if (lenIsFull && (posRaw === undefined || posRaw === 0)) {
        return { ok: true, scad: `[${face}]` };
    }
    const pos = posRaw === undefined ? { ok: true, scad: "0" } : writeValue(posRaw, undefined, undefined, registry);
    if (!pos.ok) {
        return pos;
    }
    if (lenIsFull) {
        return { ok: true, scad: `[${face}, ${pos.scad}]` };
    }
    const len = writeValue(lenRaw, undefined, undefined, registry);
    if (!len.ok) {
        return len;
    }
    return { ok: true, scad: `[${face}, ${pos.scad}, ${len.scad}]` };
}
function writeSelectiveGrid(value, registry) {
    return writeFields(value, ["start", "end", "value"], SELECTIVE_GRID, registry);
}
function fieldTypeOf(ownerFqn, field, registry) {
    if (!registry) {
        return axisFieldType(ownerFqn, field);
    }
    const block = registry.get(ownerFqn)?.block;
    if (!block) {
        return axisFieldType(ownerFqn, field);
    }
    const property = resolveEffectiveMembers(block, registry).find((member) => member.kind === "property" && member.name === field);
    if (!property || property.kind !== "property") {
        return axisFieldType(ownerFqn, field);
    }
    return substituteGenericField(ownerFqn, { typeFqn: property.typeFqn || undefined, type: property.type }, registry);
}
function substituteGenericField(ownerFqn, raw, registry) {
    const paramName = genericParameterName(raw);
    if (!paramName) {
        return raw;
    }
    const bound = genericBindings(ownerFqn, registry).get(paramName);
    if (!bound) {
        return raw;
    }
    if (bound.kind === "named") {
        return { typeFqn: bound.fqn, type: bound };
    }
    return { type: bound };
}
function genericParameterName(raw) {
    if (raw.type?.kind === "genericParam") {
        return raw.type.name;
    }
    if (raw.type?.kind === "named" && !raw.type.fqn.includes(".")) {
        return raw.type.fqn;
    }
    if (raw.typeFqn && !raw.typeFqn.includes(".")) {
        return raw.typeFqn;
    }
    return undefined;
}
/** Bind a closed type's generic parameters, then its ancestors, child first. */
function genericBindings(fqn, registry) {
    const env = new Map();
    const seen = new Set();
    let current = registry.get(fqn)?.block;
    while (current && !seen.has(current.type)) {
        seen.add(current.type);
        applyOwnDefaults(current, env);
        const parent = current.baseType ? registry.get(current.baseType)?.block : undefined;
        applyBaseArguments(current, parent, env);
        current = parent;
    }
    return env;
}
function applyOwnDefaults(block, env) {
    for (const parameter of block.genericTypes ?? []) {
        if (env.has(parameter.name)) {
            continue;
        }
        const fallback = defaultTypeExpression(parameter.defaultType);
        if (fallback) {
            env.set(parameter.name, fallback);
        }
    }
}
function applyBaseArguments(child, parent, env) {
    const parameters = parent?.genericTypes;
    if (!parameters || parameters.length === 0) {
        return;
    }
    const expr = child.baseTypeExpression;
    if (!expr || expr.kind !== "named" || expr.fqn !== parent.type) {
        return;
    }
    const args = expr.typeArguments ?? [];
    parameters.forEach((parameter, index) => {
        const arg = args[index];
        const resolved = arg ? resolveBoundType(arg, env) : undefined;
        const fallback = resolved ? undefined : defaultTypeExpression(parameter.defaultType);
        const chosen = resolved ?? fallback;
        if (chosen) {
            env.set(parameter.name, chosen);
        }
    });
}
function resolveBoundType(expr, env) {
    if (expr.kind === "named" || expr.kind === "union" || expr.kind === "anonymousStruct") {
        return expr;
    }
    if (expr.kind === "genericParam") {
        return env.get(expr.name);
    }
    if (expr.kind === "grouped") {
        return resolveBoundType(expr.expression, env);
    }
    return undefined;
}
function defaultTypeExpression(defaultType) {
    if (!defaultType?.includes(".")) {
        return undefined;
    }
    return { kind: "named", fqn: defaultType };
}
function axisFieldType(ownerFqn, field) {
    if ((ownerFqn === SELECTIVE_GRID || ownerFqn === AXIS_XY) && (field === "start" || field === "end" || field === "x" || field === "y")) {
        return { typeFqn: field === "start" || field === "end" ? AXIS_XY : undefined };
    }
    return undefined;
}
function declaredFields(fqn, registry) {
    if (!fqn || !registry) {
        return undefined;
    }
    const block = registry.get(fqn)?.block;
    if (!block) {
        return undefined;
    }
    return resolveEffectiveMembers(block, registry).flatMap((member) => member.kind === "property" ? [member.name] : []);
}
function resolvedHead(fqn, registry) {
    if (!fqn || !registry) {
        return fqn;
    }
    const block = registry.get(fqn)?.block;
    if (!block) {
        return fqn;
    }
    const chain = collectBaseTypeChain(block, registry).map((entry) => entry.type);
    if (chain.includes(WALL_GAP) || fqn === WALL_GAP) {
        return WALL_GAP;
    }
    if (fqn === SIZE_XYZ || fqn === OFFSET_XYZ || fqn === ROTATION_XYZ || fqn === AXIS_XY || fqn === AXIS_XYZ) {
        return fqn;
    }
    if (fqn === FACE_MAP_XY || fqn === FACE_MAP_XYZ || fqn === SELECTIVE_GRID) {
        return fqn;
    }
    return fqn;
}
function isWallGap(fqn, registry) {
    if (!fqn) {
        return false;
    }
    if (fqn === WALL_GAP) {
        return true;
    }
    const block = registry?.get(fqn)?.block;
    if (!block || !registry) {
        return false;
    }
    return collectBaseTypeChain(block, registry).some((entry) => entry.type === WALL_GAP);
}
function isEnum(fqn, registry) {
    const block = registry?.get(fqn)?.block;
    if (!block) {
        return false;
    }
    if (block.type === ENUM_TYPE || block.baseType?.includes("EnumType") || block.baseType?.includes("MBEnum")) {
        return true;
    }
    if (!registry) {
        return false;
    }
    return collectBaseTypeChain(block, registry).some((entry) => entry.type === ENUM_TYPE || entry.baseType?.includes("MBEnum") === true);
}
function isColor(fqn, registry) {
    if (!fqn) {
        return false;
    }
    if (fqn === COLOR_TYPE) {
        return true;
    }
    const block = registry?.get(fqn)?.block;
    if (!block || !registry) {
        return false;
    }
    return collectBaseTypeChain(block, registry).some((entry) => entry.type === COLOR_TYPE || entry.baseType === COLOR_TYPE);
}
/** Members of an enum, in values order. Undefined when the type is not an enum. */
export function enumOptions(fqn, registry) {
    if (!registry || !isEnum(fqn, registry)) {
        return undefined;
    }
    const block = registry.get(fqn)?.block;
    if (!block) {
        return undefined;
    }
    const options = [];
    for (const child of compositionChildren(block, "values")) {
        if (child.kind !== "blockInstance") {
            continue;
        }
        const id = child.instance.id;
        const catalog = child.instance.memberValues.value;
        if (!id || id.kind !== "literal" || typeof id.value !== "string") {
            continue;
        }
        if (catalog?.kind !== "literal" || typeof catalog.value !== "string") {
            continue;
        }
        options.push({ id: id.value, token: catalog.value });
    }
    return options;
}
const DROPDOWN_OPTION = /^[^,:\][\n]+$/;
/** Customizer dropdown for a field whose whole value is one enum token. */
export function enumDropdown(type, scad, registry) {
    const token = quotedToken(scad);
    if (token === undefined || !registry) {
        return undefined;
    }
    for (const fqn of namedFqns(type)) {
        const options = enumOptions(fqn, registry);
        if (!options || options.length === 0 || !options.some((option) => option.token === token)) {
            continue;
        }
        if (options.some((option) => !DROPDOWN_OPTION.test(option.token) || !DROPDOWN_OPTION.test(option.id))) {
            return undefined;
        }
        return `[${options.map((option) => `${option.token}:${option.id}`).join(", ")}]`;
    }
    return undefined;
}
function quotedToken(scad) {
    if (scad.length < 2 || !scad.startsWith('"') || !scad.endsWith('"')) {
        return undefined;
    }
    return scad.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
}
function namedFqns(type) {
    if (type?.kind === "named") {
        return [type.fqn];
    }
    if (type?.kind === "union") {
        return type.alternatives.flatMap((alternative) => namedFqns(alternative));
    }
    if (type?.kind === "grouped") {
        return namedFqns(type.expression);
    }
    return [];
}
function enumToken(fqn, memberId, registry) {
    const block = registry?.get(fqn)?.block;
    if (!block) {
        return undefined;
    }
    for (const child of compositionChildren(block, "values")) {
        if (child.kind !== "blockInstance") {
            continue;
        }
        const id = child.instance.id;
        if (!id || id.kind !== "literal" || id.value !== memberId) {
            continue;
        }
        const catalog = child.instance.memberValues.value;
        if (catalog?.kind === "literal" && typeof catalog.value === "string") {
            return catalog.value;
        }
    }
    return undefined;
}
function hasTriple(value) {
    return typeof value.x === "number" && typeof value.y === "number" && typeof value.z === "number";
}
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
//# sourceMappingURL=serialize.js.map