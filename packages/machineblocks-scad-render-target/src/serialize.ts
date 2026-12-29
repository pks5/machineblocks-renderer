import type { BlockDefinition, LiteralValue, TypeExpression } from "@blockml/bom";
import { collectBaseTypeChain, resolveEffectiveMembers, type TypeRegistry } from "@blockml/framework";
import { encodeValue, type EnumOption, type FieldCodec, type ScalarCodec, type StructShape, type ValueCodec } from "./codec.js";
import { compositionChildren } from "./composition.js";
import { formatScad, type ScadValue } from "./scad-value.js";

export { scadString } from "./scad-value.js";
export type { EnumOption } from "./codec.js";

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
const FACE_AXIS_XY = "com.machineblocks.bml.type.FaceAxisXY";
const NUMBER_TYPE = "org.blockml.bml.type.Number";
const BOOLEAN_TYPE = "org.blockml.bml.type.Boolean";
/**
 * Constant(Boolean) singletons. A boolean value only matches its own constant; other
 * values pass through because a literal's own typeFqn may name the first union arm.
 */
const BOOLEAN_CONSTANTS: Record<string, boolean> = {
  "org.blockml.bml.type.Boolean.True": true,
  "org.blockml.bml.type.Boolean.False": false,
};
const NUMBER_TYPES: ReadonlySet<string> = new Set([
  NUMBER_TYPE,
  "org.blockml.bml.type.Decimal",
  "org.blockml.bml.type.Integer",
  "org.blockml.bml.type.Float",
]);
/** Their members are facets such as precision or minLength, not value fields. */
const FACET_BASES: ReadonlySet<string> = new Set([
  "org.blockml.bml.type.PrimitiveType",
  "org.blockml.bml.type.ConstantType",
  ENUM_TYPE,
]);

export interface SerializeOptions {
  registry?: TypeRegistry | undefined;
  typeFqn?: string | undefined;
  type?: TypeExpression | undefined;
}

export interface SerializeSuccess {
  ok: true;
  scad: string;
}

export interface SerializeFailure {
  ok: false;
  message: string;
}

export function isIdentifier(raw: string): boolean {
  return IDENTIFIER.test(raw.trim());
}

/** Customizer JSON stores every value as a string. Strings stay unquoted. */
export function presetParameterValue(value: LiteralValue, options?: SerializeOptions): string | undefined {
  const scad = serializeLiteral(value, options);
  if (scad === undefined) {
    return undefined;
  }
  if (scad.startsWith('"') && scad.endsWith('"')) {
    return scad.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  }
  return scad;
}

export function serializeLiteral(value: LiteralValue, options?: SerializeOptions): string | undefined {
  const outcome = serializeTyped(value.value, {
    registry: options?.registry,
    typeFqn: options?.typeFqn ?? value.typeFqn,
    type: options?.type,
  });
  return outcome.ok ? outcome.scad : undefined;
}

export function serializeTyped(value: unknown, options: SerializeOptions = {}): SerializeSuccess | SerializeFailure {
  return written(compileCodec(options), value);
}

/** Codec of the type serializeTyped writes with the same options. */
export function compileCodec(options: SerializeOptions = {}): ValueCodec {
  return compileValue(options.type, options.typeFqn, options.registry, []);
}

/** Codec of a literal, the one serializeLiteral writes with the same options. */
export function literalCodec(value: LiteralValue, options?: SerializeOptions): ValueCodec {
  return compileCodec({ registry: options?.registry, typeFqn: options?.typeFqn ?? value.typeFqn, type: options?.type });
}

/** What serializeLiteral writes, with the codec and the value before printing. */
export function encodeLiteral(
  value: LiteralValue,
  options?: SerializeOptions,
): { ok: true; codec: ValueCodec; value: ScadValue; scad: string } | SerializeFailure {
  const codec = literalCodec(value, options);
  const encoded = encodeValue(codec, value.value);
  return encoded.ok ? { ok: true, codec, value: encoded.value, scad: formatScad(encoded.value) } : encoded;
}

/** Codec of one struct property, the one serializeStructProperty writes with. */
export function structFieldCodec(ownerFqn: string, field: string, registry: TypeRegistry): ValueCodec {
  const fieldType = fieldTypeOf(ownerFqn, field, registry);
  return compileValue(fieldType?.type, fieldType?.typeFqn, registry, []);
}

function written(codec: ValueCodec, value: unknown): SerializeSuccess | SerializeFailure {
  const encoded = encodeValue(codec, value);
  return encoded.ok ? { ok: true, scad: formatScad(encoded.value) } : encoded;
}

/** Property names of a struct, in declaration order. Undefined when the type is absent. */
export function structPropertyNames(fqn: string, registry: TypeRegistry): string[] | undefined {
  return declaredFields(fqn, registry);
}

/** Declared type of a struct property, with generic parameters substituted. */
export function structFieldType(
  ownerFqn: string,
  field: string,
  registry: TypeRegistry,
): { typeFqn?: string | undefined; type?: TypeExpression | undefined } | undefined {
  return fieldTypeOf(ownerFqn, field, registry);
}

/** Serialize one struct property the same way the struct writer does. */
export function serializeStructProperty(
  value: Record<string, unknown>,
  field: string,
  ownerFqn: string,
  registry: TypeRegistry,
): SerializeSuccess | SerializeFailure {
  if (!(field in value)) {
    return { ok: false, message: `Struct is missing ${field}.` };
  }
  return written(structFieldCodec(ownerFqn, field, registry), value[field]);
}

function compileValue(
  type: TypeExpression | undefined,
  typeFqn: string | undefined,
  registry: TypeRegistry | undefined,
  stack: readonly string[],
): ValueCodec {
  const described = describe(type, typeFqn);
  if (described.kind === "union") {
    return {
      kind: "union",
      alternatives: described.alternatives.map((alternative) => compileValue(alternative, undefined, registry, stack)),
    };
  }
  if (described.list) {
    return { kind: "list", element: compileValue(described.element, described.elementFqn, registry, stack) };
  }
  return compileScalar(described.fqn, registry, stack);
}

function compileScalar(fqn: string | undefined, registry: TypeRegistry | undefined, stack: readonly string[]): ValueCodec {
  if (!fqn) {
    return { kind: "scalar" };
  }
  if (stack.includes(fqn)) {
    return { kind: "recursive", type: fqn };
  }
  const inner = [...stack, fqn];
  const codec: ScalarCodec = { kind: "scalar", type: fqn };
  const pinned = BOOLEAN_CONSTANTS[fqn];
  if (pinned !== undefined) {
    codec.pinned = pinned;
  }
  if (fqn === BOOLEAN_TYPE) {
    codec.boolean = true;
  }
  if (fqn === AUTO_TYPE) {
    codec.auto = true;
  }
  if (isEnum(fqn, registry)) {
    codec.enum = enumOptions(fqn, registry) ?? [];
  }
  if (isColor(fqn, registry)) {
    codec.color = true;
  }
  if (isNumber(fqn, registry)) {
    codec.number = true;
  }
  const shape = structShape(fqn, registry, inner);
  if (shape) {
    codec.shape = shape;
    return codec;
  }
  const fields = valueFields(fqn, registry, inner);
  if (fields) {
    codec.fields = fields;
  }
  return codec;
}

/** Struct types with their own vector form, in the serializer's order. */
function structShape(fqn: string, registry: TypeRegistry | undefined, stack: readonly string[]): StructShape | undefined {
  if (isWallGap(fqn, registry)) {
    const face = registry && isEnum(FACE_AXIS_XY, registry) ? FACE_AXIS_XY : undefined;
    return { kind: "wallGap", face: compileValue(undefined, face, registry, stack) };
  }
  if (fqn === SELECTIVE_GRID) {
    return {
      kind: "selectiveGrid",
      fields: ["start", "end", "value"].map((name) => fieldCodec(fqn, name, registry, stack)),
    };
  }
  if (fqn === FACE_MAP_XY) {
    return { kind: "faceMapXY" };
  }
  if (fqn === FACE_MAP_XYZ) {
    return { kind: "faceMapXYZ" };
  }
  if (fqn === AXIS_XYZ) {
    return { kind: "axisXYZ" };
  }
  if (fqn === AXIS_XY) {
    return { kind: "vector", vectorFields: ["x", "y"] };
  }
  if (fqn === SIZE_XYZ || fqn === OFFSET_XYZ || fqn === ROTATION_XYZ) {
    return { kind: "vector", vectorFields: ["x", "y", "z"] };
  }
  return undefined;
}

/** Declared value fields of a struct. Primitive, constant, and enum members are facets, not fields. */
function valueFields(fqn: string, registry: TypeRegistry | undefined, stack: readonly string[]): FieldCodec[] | undefined {
  const block = registry?.get(fqn)?.block;
  if (!block || !registry) {
    return undefined;
  }
  if (collectBaseTypeChain(block, registry).some((entry) => FACET_BASES.has(entry.type))) {
    return undefined;
  }
  return declaredFields(fqn, registry)?.map((name) => fieldCodec(fqn, name, registry, stack));
}

function fieldCodec(ownerFqn: string, name: string, registry: TypeRegistry | undefined, stack: readonly string[]): FieldCodec {
  const fieldType = fieldTypeOf(ownerFqn, name, registry);
  return { name, codec: compileValue(fieldType?.type, fieldType?.typeFqn, registry, stack) };
}

function isNumber(fqn: string, registry: TypeRegistry | undefined): boolean {
  if (NUMBER_TYPES.has(fqn)) {
    return true;
  }
  const block = registry?.get(fqn)?.block;
  if (!block || !registry) {
    return false;
  }
  return collectBaseTypeChain(block, registry).some((entry) => entry.type === NUMBER_TYPE);
}

interface DescribedType {
  kind: "named" | "union";
  fqn?: string | undefined;
  list: boolean;
  element?: TypeExpression | undefined;
  elementFqn?: string | undefined;
  alternatives: TypeExpression[];
}

function describe(type: TypeExpression | undefined, typeFqn: string | undefined): DescribedType {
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

function bareFqn(typeFqn: string | undefined): string | undefined {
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

function fieldTypeOf(
  ownerFqn: string,
  field: string,
  registry: TypeRegistry | undefined,
): { typeFqn?: string | undefined; type?: TypeExpression | undefined } | undefined {
  if (!registry) {
    return axisFieldType(ownerFqn, field);
  }
  const block = registry.get(ownerFqn)?.block;
  if (!block) {
    return axisFieldType(ownerFqn, field);
  }
  const property = resolveEffectiveMembers(block, registry).find(
    (member) => member.kind === "property" && member.name === field,
  );
  if (!property || property.kind !== "property") {
    return axisFieldType(ownerFqn, field);
  }
  return substituteGenericField(ownerFqn, { typeFqn: property.typeFqn || undefined, type: property.type }, registry);
}

function substituteGenericField(
  ownerFqn: string,
  raw: { typeFqn?: string | undefined; type?: TypeExpression | undefined },
  registry: TypeRegistry,
): { typeFqn?: string | undefined; type?: TypeExpression | undefined } {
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

function genericParameterName(raw: {
  typeFqn?: string | undefined;
  type?: TypeExpression | undefined;
}): string | undefined {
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
function genericBindings(fqn: string, registry: TypeRegistry): Map<string, TypeExpression> {
  const env = new Map<string, TypeExpression>();
  const seen = new Set<string>();
  let current: BlockDefinition | undefined = registry.get(fqn)?.block;
  while (current && !seen.has(current.type)) {
    seen.add(current.type);
    applyOwnDefaults(current, env);
    const parent = current.baseType ? registry.get(current.baseType)?.block : undefined;
    applyBaseArguments(current, parent, env);
    current = parent;
  }
  return env;
}

function applyOwnDefaults(block: BlockDefinition, env: Map<string, TypeExpression>): void {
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

function applyBaseArguments(
  child: BlockDefinition,
  parent: BlockDefinition | undefined,
  env: Map<string, TypeExpression>,
): void {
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

function resolveBoundType(expr: TypeExpression, env: ReadonlyMap<string, TypeExpression>): TypeExpression | undefined {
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

function defaultTypeExpression(defaultType: string | undefined): TypeExpression | undefined {
  if (!defaultType?.includes(".")) {
    return undefined;
  }
  return { kind: "named", fqn: defaultType };
}

function axisFieldType(ownerFqn: string, field: string): { typeFqn?: string | undefined } | undefined {
  if ((ownerFqn === SELECTIVE_GRID || ownerFqn === AXIS_XY) && (field === "start" || field === "end" || field === "x" || field === "y")) {
    return { typeFqn: field === "start" || field === "end" ? AXIS_XY : undefined };
  }
  return undefined;
}

function declaredFields(fqn: string | undefined, registry: TypeRegistry | undefined): string[] | undefined {
  if (!fqn || !registry) {
    return undefined;
  }
  const block = registry.get(fqn)?.block;
  if (!block) {
    return undefined;
  }
  return resolveEffectiveMembers(block, registry).flatMap((member) =>
    member.kind === "property" ? [member.name] : [],
  );
}

function isWallGap(fqn: string | undefined, registry: TypeRegistry | undefined): boolean {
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

function isEnum(fqn: string, registry: TypeRegistry | undefined): boolean {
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
  return collectBaseTypeChain(block, registry).some(
    (entry) => entry.type === ENUM_TYPE || entry.baseType?.includes("MBEnum") === true,
  );
}

function isColor(fqn: string | undefined, registry: TypeRegistry | undefined): boolean {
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
export function enumOptions(fqn: string, registry: TypeRegistry | undefined): EnumOption[] | undefined {
  if (!registry || !isEnum(fqn, registry)) {
    return undefined;
  }
  const block = registry.get(fqn)?.block;
  if (!block) {
    return undefined;
  }
  const options: EnumOption[] = [];
  for (const child of compositionChildren(block, "values", registry)) {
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
export function enumDropdown(
  type: TypeExpression | undefined,
  scad: string,
  registry: TypeRegistry | undefined,
): string | undefined {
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

function quotedToken(scad: string): string | undefined {
  if (scad.length < 2 || !scad.startsWith('"') || !scad.endsWith('"')) {
    return undefined;
  }
  return scad.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
}

function namedFqns(type: TypeExpression | undefined): string[] {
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
