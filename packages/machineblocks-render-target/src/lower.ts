import type { PropertyDefinition, TypeExpression } from "@blockml/bom";
import { parseExpression, type ExpressionNode, type TypeRegistry } from "@blockml/framework";
import { FUNCTION_NO_RUNTIME, LEAF_VALUE_UNSUPPORTED } from "./diagnostics.js";
import { isIdentifier, serializeTyped, type SerializeOptions } from "./serialize.js";

/** #math capabilities with a native OpenSCAD function of the same arguments. */
const NATIVE_MATH: Record<string, string> = {
  "#math.min": "min",
  "#math.max": "max",
  "#math.floor": "floor",
  "#math.ceil": "ceil",
  "#math.round": "round",
  "#math.abs": "abs",
  "#math.pow": "pow",
  "#math.sqrt": "sqrt",
};

/** OpenSCAD form of a #math call over already lowered arguments. Undefined when there is none. */
export function scadMathCall(callee: string, args: readonly string[]): string | undefined {
  const native = NATIVE_MATH[callee];
  if (native) {
    return `${native}(${args.join(", ")})`;
  }
  if (callee === "#math.round_n" && args.length === 2) {
    const [x, n] = args as [string, string];
    const factor = /^\d+$/.test(n.trim()) ? String(10 ** Number(n)) : `pow(10, ${n})`;
    return `(round(${grouped(x)} * ${factor}) / ${factor})`;
  }
  if (callee === "#math.clamp" && args.length === 3) {
    const [x, lo, hi] = args as [string, string, string];
    return `min(max(${x}, ${lo}), ${hi})`;
  }
  return undefined;
}

function grouped(scad: string): string {
  const text = scad.trim();
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(text) || /^-?\d+(\.\d+)?$/.test(text) || enclosed(text)) {
    return text;
  }
  return `(${text})`;
}

function enclosed(text: string): boolean {
  if (!text.startsWith("(") || !text.endsWith(")")) {
    return false;
  }
  let depth = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === "(") {
      depth += 1;
    } else if (char === ")") {
      depth -= 1;
      if (depth === 0 && index < text.length - 1) {
        return false;
      }
    }
  }
  return depth === 0;
}

function foldMath(callee: string, args: readonly number[]): number | undefined {
  const [a = 0, b = 0, c = 0] = args;
  switch (callee) {
    case "#math.min":
      return Math.min(a, b);
    case "#math.max":
      return Math.max(a, b);
    case "#math.floor":
      return Math.floor(a);
    case "#math.ceil":
      return Math.ceil(a);
    case "#math.round":
      return Math.round(a);
    case "#math.abs":
      return Math.abs(a);
    case "#math.pow":
      return Math.pow(a, b);
    case "#math.sqrt":
      return Math.sqrt(a);
    case "#math.round_n":
      return Math.round(a * Math.pow(10, b)) / Math.pow(10, b);
    case "#math.clamp":
      return Math.min(Math.max(a, b), c);
    default:
      return undefined;
  }
}

const INDEX_FIELDS: Record<string, readonly string[]> = {
  "com.machineblocks.bml.type.AxisXY": ["x", "y"],
  "com.machineblocks.bml.type.AxisXYZ": ["x", "y", "z"],
  "com.machineblocks.bml.type.SizeXYZ": ["x", "y", "z"],
  "com.machineblocks.bml.type.OffsetXYZ": ["x", "y", "z"],
  "com.machineblocks.bml.type.RotationXYZ": ["x", "y", "z"],
  "com.machineblocks.bml.type.FaceMapXY": ["xNeg", "xPos", "yNeg", "yPos"],
  "com.machineblocks.bml.type.FaceMapXYZ": ["xNeg", "xPos", "yNeg", "yPos", "zNeg", "zPos"],
  "com.machineblocks.bml.type.WallGap": ["face", "pos", "len"],
  "com.machineblocks.bml.type.SelectiveGrid": ["start", "end", "value"],
};

const WALL_GAP = "com.machineblocks.bml.type.WallGap";

const FIELD_TYPES: Record<string, Record<string, string>> = {
  [WALL_GAP]: { face: "com.machineblocks.bml.type.FaceAxisXY" },
  "com.machineblocks.bml.type.SelectiveGrid": {
    start: "com.machineblocks.bml.type.AxisXY",
    end: "com.machineblocks.bml.type.AxisXY",
  },
};

export interface PropertyType {
  typeFqn?: string | undefined;
  type?: TypeExpression | undefined;
}

/** Maps @bean.capability to the OpenSCAD function that implements it. */
export type CapabilityResolver = (
  bean: string,
  capability: string,
) => { ok: true; functionName: string } | LowerError;

export interface LowerScope {
  registry?: TypeRegistry | undefined;
  typeFqn?: string | undefined;
  type?: TypeExpression | undefined;
  properties: ReadonlyMap<string, PropertyType>;
  locals: ReadonlySet<string>;
  capabilities?: CapabilityResolver | undefined;
}

export interface Lowered {
  ok: true;
  scad: string;
  constant: boolean;
}

export interface LowerError {
  ok: false;
  code: string;
  message: string;
}

export function lowerExpression(raw: string, scope: LowerScope): Lowered | LowerError {
  const parsed = parseExpression(raw);
  if (!parsed.ok) {
    return { ok: false, code: LEAF_VALUE_UNSUPPORTED, message: parsed.error.message };
  }
  return lowerNode(parsed.result.ast, scope);
}

export function lowerMember(
  kind: "literal" | "expression",
  literal: unknown,
  raw: string | undefined,
  scope: LowerScope,
): Lowered | LowerError {
  if (kind === "expression") {
    return lowerExpression(raw ?? "", scope);
  }
  const outcome = serializeTyped(literal, scopeOptions(scope));
  if (!outcome.ok) {
    return { ok: false, code: LEAF_VALUE_UNSUPPORTED, message: outcome.message };
  }
  return { ok: true, scad: outcome.scad, constant: true };
}

export function propertyTypesOf(
  members: readonly { kind: string; name: string; typeFqn?: string; type?: TypeExpression }[],
): Map<string, PropertyType> {
  const types = new Map<string, PropertyType>();
  for (const member of members) {
    if (member.kind !== "property") {
      continue;
    }
    types.set(member.name, { typeFqn: member.typeFqn || undefined, type: member.type });
  }
  return types;
}

export function asProperty(member: { kind: string }): member is PropertyDefinition {
  return member.kind === "property";
}

function lowerNode(node: ExpressionNode, scope: LowerScope): Lowered | LowerError {
  const folded = tryFold(node);
  if (folded !== undefined) {
    const outcome = serializeTyped(folded, scopeOptions(scope));
    if (outcome.ok) {
      return { ok: true, scad: outcome.scad, constant: true };
    }
  }
  switch (node.kind) {
    case "literal":
      return lowerMember("literal", node.value, undefined, scope);
    case "array":
      return lowerList(node.elements, scope);
    case "object":
      return lowerObject(node.entries, scope);
    case "binary": {
      const left = lowerNode(node.left, scope);
      if (!left.ok) {
        return left;
      }
      const right = lowerNode(node.right, untyped(scope));
      if (!right.ok) {
        return right;
      }
      return { ok: true, scad: `(${left.scad} ${node.operator} ${right.scad})`, constant: false };
    }
    case "call":
      return lowerCall(node.callee, node.args, scope);
    case "property":
      return lowerProperty(node.path, scope);
    case "interpolated":
      return { ok: false, code: LEAF_VALUE_UNSUPPORTED, message: "Interpolated text is not a SCAD expression." };
    default:
      return { ok: false, code: LEAF_VALUE_UNSUPPORTED, message: "Expression cannot be lowered." };
  }
}

function lowerList(elements: readonly ExpressionNode[], scope: LowerScope): Lowered | LowerError {
  const elementScope = listElementScope(scope);
  const parts: string[] = [];
  let constant = true;
  for (const element of elements) {
    const lowered = lowerNode(element, elementScope);
    if (!lowered.ok) {
      return lowered;
    }
    constant &&= lowered.constant;
    parts.push(lowered.scad);
  }
  return { ok: true, scad: `[${parts.join(", ")}]`, constant };
}

function lowerObject(entries: Record<string, ExpressionNode>, scope: LowerScope): Lowered | LowerError {
  const foldedEntries: Record<string, unknown> = {};
  const dynamic: Record<string, Lowered> = {};
  let constant = true;
  for (const [key, node] of Object.entries(entries)) {
    const lowered = lowerNode(node, fieldScope(scope, key));
    if (!lowered.ok) {
      return lowered;
    }
    dynamic[key] = lowered;
    constant &&= lowered.constant;
    const value = tryFold(node);
    if (value !== undefined) {
      foldedEntries[key] = value;
    }
  }
  if (constant) {
    const outcome = serializeTyped(foldedEntries, scopeOptions(scope));
    if (outcome.ok) {
      return { ok: true, scad: outcome.scad, constant: true };
    }
  }
  if (isWallGap(scope.typeFqn)) {
    return lowerDynamicWallGap(dynamic);
  }
  const fields = indexFields(scope.typeFqn) ?? Object.keys(entries);
  const parts: string[] = [];
  for (const field of fields) {
    const lowered = dynamic[field];
    if (!lowered) {
      return { ok: false, code: LEAF_VALUE_UNSUPPORTED, message: `Expression object is missing ${field}.` };
    }
    parts.push(lowered.scad);
  }
  return { ok: true, scad: `[${parts.join(", ")}]`, constant: false };
}

function lowerCall(callee: string, args: readonly ExpressionNode[], scope: LowerScope): Lowered | LowerError {
  const noRuntime: LowerError = { ok: false, code: FUNCTION_NO_RUNTIME, message: `${callee} has no OpenSCAD runtime.` };
  if (callee.startsWith("#model") || callee.includes("@bean") || callee.startsWith("@model")) {
    return noRuntime;
  }
  const bean = callee.startsWith("@") ? /^@([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)$/.exec(callee) : undefined;
  if (callee.startsWith("@") && (!bean || !scope.capabilities)) {
    return noRuntime;
  }
  const parts: string[] = [];
  for (const arg of args) {
    const lowered = lowerNode(arg, untyped(scope));
    if (!lowered.ok) {
      return lowered;
    }
    parts.push(lowered.scad);
  }
  if (bean && scope.capabilities) {
    const resolved = scope.capabilities(bean[1] ?? "", bean[2] ?? "");
    if (!resolved.ok) {
      return resolved;
    }
    return { ok: true, scad: `${resolved.functionName}(${parts.join(", ")})`, constant: false };
  }
  const scad = scadMathCall(callee, parts);
  if (!scad) {
    return noRuntime;
  }
  return { ok: true, scad, constant: false };
}

function lowerProperty(path: string[], scope: LowerScope): Lowered | LowerError {
  const segments = path.flatMap((segment) => segment.split(".")).filter((segment) => segment.length > 0);
  if (segments[0] === "#this") {
    segments.shift();
  }
  const head = segments[0];
  if (!head || head.startsWith("@") || head.startsWith("#")) {
    return {
      ok: false,
      code: FUNCTION_NO_RUNTIME,
      message: `${path.join(".")} has no OpenSCAD runtime.`,
    };
  }
  if (segments.length === 1 && !scope.properties.has(head) && !scope.locals.has(head)) {
    const token = enumConstant(head, scope);
    if (token) {
      return { ok: true, scad: token, constant: true };
    }
  }
  if (!isIdentifier(head)) {
    return { ok: false, code: LEAF_VALUE_UNSUPPORTED, message: `${head} is not a SCAD name.` };
  }
  let scad = head;
  let current = scope.properties.get(head);
  for (let index = 1; index < segments.length; index += 1) {
    const field = segments[index];
    if (!field) {
      continue;
    }
    const fields = indexFields(current?.typeFqn);
    const ordinal = fields?.indexOf(field) ?? -1;
    if (ordinal < 0) {
      return { ok: false, code: LEAF_VALUE_UNSUPPORTED, message: `${head} has no SCAD index for ${field}.` };
    }
    scad = `${scad}[${ordinal}]`;
    current = undefined;
  }
  return { ok: true, scad, constant: false };
}

function enumConstant(name: string, scope: LowerScope): string | undefined {
  const outcome = serializeTyped(name, scopeOptions(scope));
  if (!outcome.ok) {
    return undefined;
  }
  if (outcome.scad === `"${name}"`) {
    return undefined;
  }
  return outcome.scad;
}

function listElementScope(scope: LowerScope): LowerScope {
  const type = scope.type;
  if (type?.kind === "named" && type.multiplicity) {
    return {
      ...scope,
      typeFqn: type.fqn,
      type: {
        kind: "named",
        fqn: type.fqn,
        ...(type.typeArguments ? { typeArguments: type.typeArguments } : {}),
      },
    };
  }
  if (type?.kind === "grouped" && type.multiplicity) {
    const inner = type.expression;
    return { ...scope, type: inner, typeFqn: inner.kind === "named" ? inner.fqn : undefined };
  }
  return untyped(scope);
}

function lowerDynamicWallGap(dynamic: Record<string, Lowered>): Lowered | LowerError {
  const face = dynamic.face;
  if (!face) {
    return { ok: false, code: LEAF_VALUE_UNSUPPORTED, message: "Expression object is missing face." };
  }
  const pos = dynamic.pos ?? dynamic.position;
  const len = dynamic.len ?? dynamic.length;
  const lenIsFull = !len || (len.constant && (len.scad === '"full"' || len.scad === '"Full"'));
  const posScad = pos?.scad ?? "0";
  const posConstant = pos ? pos.constant : true;
  if (lenIsFull && (!pos || (pos.constant && pos.scad === "0"))) {
    return { ok: true, scad: `[${face.scad}]`, constant: face.constant };
  }
  if (lenIsFull || !len) {
    return { ok: true, scad: `[${face.scad}, ${posScad}]`, constant: face.constant && posConstant };
  }
  return {
    ok: true,
    scad: `[${face.scad}, ${posScad}, ${len.scad}]`,
    constant: face.constant && posConstant && len.constant,
  };
}

function isWallGap(typeFqn: string | undefined): boolean {
  return typeFqn?.split("(")[0]?.trim() === WALL_GAP;
}

function fieldScope(scope: LowerScope, field: string): LowerScope {
  const head = scope.typeFqn?.split("(")[0]?.trim();
  const typeFqn = head ? FIELD_TYPES[head]?.[field] : undefined;
  if (!typeFqn) {
    return untyped(scope);
  }
  return { ...scope, typeFqn, type: undefined };
}

function untyped(scope: LowerScope): LowerScope {
  return { ...scope, typeFqn: undefined, type: undefined };
}

function scopeOptions(scope: LowerScope): SerializeOptions {
  return { registry: scope.registry, typeFqn: scope.typeFqn, type: scope.type };
}

function indexFields(typeFqn: string | undefined): readonly string[] | undefined {
  if (!typeFqn) {
    return undefined;
  }
  const head = typeFqn.split("(")[0]?.trim();
  return head ? INDEX_FIELDS[head] : undefined;
}

function tryFold(node: ExpressionNode): unknown {
  switch (node.kind) {
    case "literal":
      return node.value;
    case "array": {
      const elements: unknown[] = [];
      for (const element of node.elements) {
        const value = tryFold(element);
        if (value === undefined && !isNullLiteral(element)) {
          return undefined;
        }
        elements.push(value);
      }
      return elements;
    }
    case "object": {
      const entries: Record<string, unknown> = {};
      for (const [key, child] of Object.entries(node.entries)) {
        const value = tryFold(child);
        if (value === undefined && !isNullLiteral(child)) {
          return undefined;
        }
        entries[key] = value;
      }
      return entries;
    }
    case "binary": {
      const left = tryFold(node.left);
      const right = tryFold(node.right);
      if (typeof left !== "number" || typeof right !== "number") {
        return undefined;
      }
      switch (node.operator) {
        case "+":
          return left + right;
        case "-":
          return left - right;
        case "*":
          return left * right;
        case "/":
          return right === 0 ? undefined : left / right;
        default:
          return undefined;
      }
    }
    case "call": {
      const args = node.args.map((arg) => tryFold(arg));
      if (args.some((arg) => typeof arg !== "number")) {
        return undefined;
      }
      return foldMath(node.callee, args as number[]);
    }
    default:
      return undefined;
  }
}

function isNullLiteral(node: ExpressionNode): boolean {
  return node.kind === "literal" && node.value === null;
}
