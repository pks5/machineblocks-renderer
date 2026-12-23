import { parseExpression } from "@blockml/framework";
import { FUNCTION_NO_RUNTIME, LEAF_VALUE_UNSUPPORTED } from "./diagnostics.js";
import { generatedLocal } from "./naming.js";
import { isIdentifier, serializeTyped, structFieldType, structPropertyNames } from "./serialize.js";
/** #math capabilities with a native OpenSCAD function of the same arguments. */
const NATIVE_MATH = {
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
export function scadMathCall(callee, args) {
    const native = NATIVE_MATH[callee];
    if (native) {
        return `${native}(${args.join(", ")})`;
    }
    if (callee === "#math.round_n" && args.length === 2) {
        const [x, n] = args;
        const factor = /^\d+$/.test(n.trim()) ? String(10 ** Number(n)) : `pow(10, ${n})`;
        return `(round(${grouped(x)} * ${factor}) / ${factor})`;
    }
    if (callee === "#math.clamp" && args.length === 3) {
        const [x, lo, hi] = args;
        return `min(max(${x}, ${lo}), ${hi})`;
    }
    return undefined;
}
function grouped(scad) {
    const text = scad.trim();
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(text) || /^-?\d+(\.\d+)?$/.test(text) || enclosed(text)) {
        return text;
    }
    return `(${text})`;
}
function enclosed(text) {
    if (!text.startsWith("(") || !text.endsWith(")")) {
        return false;
    }
    let depth = 0;
    for (let index = 0; index < text.length; index += 1) {
        const char = text[index];
        if (char === "(") {
            depth += 1;
        }
        else if (char === ")") {
            depth -= 1;
            if (depth === 0 && index < text.length - 1) {
                return false;
            }
        }
    }
    return depth === 0;
}
function foldMath(callee, args) {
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
const INDEX_FIELDS = {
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
const FIELD_TYPES = {
    [WALL_GAP]: { face: "com.machineblocks.bml.type.FaceAxisXY" },
    "com.machineblocks.bml.type.SelectiveGrid": {
        start: "com.machineblocks.bml.type.AxisXY",
        end: "com.machineblocks.bml.type.AxisXY",
    },
};
export function lowerExpression(raw, scope) {
    const parsed = parseExpression(raw);
    if (!parsed.ok) {
        return { ok: false, code: LEAF_VALUE_UNSUPPORTED, message: parsed.error.message };
    }
    return lowerNode(parsed.result.ast, scope);
}
export function lowerMember(kind, literal, raw, scope) {
    if (kind === "expression") {
        return lowerExpression(raw ?? "", scope);
    }
    const outcome = serializeTyped(literal, scopeOptions(scope));
    if (!outcome.ok) {
        return { ok: false, code: LEAF_VALUE_UNSUPPORTED, message: outcome.message };
    }
    return { ok: true, scad: outcome.scad, constant: true };
}
export function propertyTypesOf(members) {
    const types = new Map();
    for (const member of members) {
        if (member.kind !== "property") {
            continue;
        }
        types.set(member.name, { typeFqn: member.typeFqn || undefined, type: member.type });
    }
    return types;
}
export function asProperty(member) {
    return member.kind === "property";
}
function lowerNode(node, scope) {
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
            const arithmetic = node.operator === "+" || node.operator === "-" || node.operator === "*" || node.operator === "/";
            const left = lowerNode(node.left, arithmetic ? scope : untyped(scope));
            if (!left.ok) {
                return left;
            }
            const right = lowerNode(node.right, untyped(scope));
            if (!right.ok) {
                return right;
            }
            return { ok: true, scad: `(${left.scad} ${node.operator} ${right.scad})`, constant: false };
        }
        case "unary": {
            const operand = lowerNode(node.operand, untyped(scope));
            if (!operand.ok) {
                return operand;
            }
            const inner = operand.scad.startsWith("-") ? `(${operand.scad})` : grouped(operand.scad);
            return { ok: true, scad: `${node.operator}${inner}`, constant: false };
        }
        case "conditional": {
            const test = tryFold(node.test);
            if (typeof test === "boolean") {
                return lowerNode(test ? node.consequent : node.alternate, scope);
            }
            const lowered = [lowerNode(node.test, untyped(scope)), lowerNode(node.consequent, scope), lowerNode(node.alternate, scope)];
            const failed = lowered.find((part) => !part.ok);
            if (failed) {
                return failed;
            }
            const [condition, consequent, alternate] = lowered.map((part) => part.scad);
            return { ok: true, scad: `(${condition} ? ${consequent} : ${alternate})`, constant: false };
        }
        case "index": {
            const target = lowerNode(node.target, untyped(scope));
            if (!target.ok) {
                return target;
            }
            const index = lowerNode(node.index, untyped(scope));
            if (!index.ok) {
                return index;
            }
            return { ok: true, scad: `${grouped(target.scad)}[${index.scad}]`, constant: false };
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
function lowerList(elements, scope) {
    const elementScope = listElementScope(scope);
    const parts = [];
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
function lowerObject(entries, scope) {
    const foldedEntries = {};
    const dynamic = {};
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
    if (constant && Object.keys(foldedEntries).length === Object.keys(entries).length) {
        const outcome = serializeTyped(foldedEntries, scopeOptions(scope));
        if (outcome.ok) {
            return { ok: true, scad: outcome.scad, constant: true };
        }
    }
    if (isWallGap(scope.typeFqn)) {
        return lowerDynamicWallGap(dynamic);
    }
    const declared = indexFields(scope.typeFqn) ? undefined : declaredFieldOrder(scope, Object.keys(entries));
    if (declared && !Array.isArray(declared)) {
        return declared;
    }
    const fields = indexFields(scope.typeFqn) ?? declared ?? Object.keys(entries);
    const parts = [];
    for (const field of fields) {
        const lowered = dynamic[field];
        if (!lowered) {
            return { ok: false, code: LEAF_VALUE_UNSUPPORTED, message: `Expression object is missing ${field}.` };
        }
        parts.push(lowered.scad);
    }
    return { ok: true, scad: `[${parts.join(", ")}]`, constant: false };
}
function lowerCall(callee, args, scope) {
    const noRuntime = { ok: false, code: FUNCTION_NO_RUNTIME, message: `${callee} has no OpenSCAD runtime.` };
    if (callee.startsWith("#model") || callee.includes("@bean") || callee.startsWith("@model")) {
        return noRuntime;
    }
    if (callee.startsWith("#lists.")) {
        return lowerListCall(callee, args, scope);
    }
    const bean = callee.startsWith("@") ? /^@([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)$/.exec(callee) : undefined;
    if (callee.startsWith("@") && (!bean || !scope.capabilities)) {
        return noRuntime;
    }
    const parts = [];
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
/** org.blockml.bml.service.Lists in OpenSCAD. concat arguments keep the list type of the target. */
function lowerListCall(callee, args, scope) {
    const argScope = callee === "#lists.concat" ? listScope(scope) : untyped(scope);
    const parts = [];
    for (const arg of args) {
        const lowered = lowerNode(arg, argScope);
        if (!lowered.ok) {
            return lowered;
        }
        parts.push(lowered.scad);
    }
    const item = generatedLocal("item");
    const [a = "", b = "", c] = parts;
    const arity = (min, max = min) => parts.length >= min && parts.length <= max;
    let scad;
    switch (callee) {
        case "#lists.concat":
            scad = `concat(${parts.join(", ")})`;
            break;
        case "#lists.size":
            scad = arity(1) ? `len(${a})` : undefined;
            break;
        case "#lists.isEmpty":
            scad = arity(1) ? `(len(${a}) == 0)` : undefined;
            break;
        case "#lists.contains":
            scad = arity(2) ? `(len([for (${item} = ${a}) if (${item} == ${b}) ${item}]) > 0)` : undefined;
            break;
        case "#lists.first":
            scad = arity(1) ? `${grouped(a)}[0]` : undefined;
            break;
        case "#lists.last": {
            const list = generatedLocal("list");
            scad = arity(1) ? `(let (${list} = ${a}) ${list}[len(${list}) - 1])` : undefined;
            break;
        }
        case "#lists.get":
            scad = arity(2) ? `${grouped(a)}[${b}]` : undefined;
            break;
        case "#lists.sequence": {
            const step = c ?? `((${a} <= ${b}) ? 1 : -1)`;
            scad = arity(2, 3) ? `[for (${item} = [${a} : ${step} : ${b}]) ${item}]` : undefined;
            break;
        }
        default:
            return { ok: false, code: FUNCTION_NO_RUNTIME, message: `${callee} has no OpenSCAD mapping.` };
    }
    if (!scad) {
        return { ok: false, code: FUNCTION_NO_RUNTIME, message: `${callee} does not take ${parts.length} argument(s).` };
    }
    return { ok: true, scad, constant: false };
}
function lowerProperty(path, scope) {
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
function enumConstant(name, scope) {
    const outcome = serializeTyped(name, scopeOptions(scope));
    if (!outcome.ok) {
        return undefined;
    }
    if (outcome.scad === `"${name}"`) {
        return undefined;
    }
    return outcome.scad;
}
/** The list arm of a union such as Boolean.False | Connector[]; the scope itself otherwise. */
function listScope(scope) {
    const type = scope.type;
    if (type?.kind !== "union") {
        return scope;
    }
    const list = type.alternatives.find((alternative) => (alternative.kind === "named" || alternative.kind === "grouped") && alternative.multiplicity !== undefined);
    if (!list) {
        return untyped(scope);
    }
    return { ...scope, type: list, typeFqn: list.kind === "named" ? list.fqn : undefined };
}
function listElementScope(scope) {
    const type = listScope(scope).type;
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
function lowerDynamicWallGap(dynamic) {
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
function isWallGap(typeFqn) {
    return typeFqn?.split("(")[0]?.trim() === WALL_GAP;
}
function fieldScope(scope, field) {
    const head = structHead(scope);
    const typeFqn = head ? FIELD_TYPES[head]?.[field] : undefined;
    if (typeFqn) {
        return { ...scope, typeFqn, type: undefined };
    }
    const declared = head && scope.registry ? structFieldType(head, field, scope.registry) : undefined;
    if (declared && (declared.typeFqn || declared.type)) {
        return { ...scope, typeFqn: declared.typeFqn, type: declared.type };
    }
    return untyped(scope);
}
function structHead(scope) {
    return scope.typeFqn?.split("(")[0]?.trim() || (scope.type?.kind === "named" ? scope.type.fqn : undefined);
}
/**
 * Struct properties from the model, in declaration order. Trailing properties the
 * object leaves out are omitted, the same positional form the serializer writes.
 */
function declaredFieldOrder(scope, keys) {
    const head = structHead(scope);
    const names = head && scope.registry ? structPropertyNames(head, scope.registry) : undefined;
    if (!names || names.length === 0) {
        return undefined;
    }
    const unknown = keys.find((key) => !names.includes(key));
    if (unknown) {
        return { ok: false, code: LEAF_VALUE_UNSUPPORTED, message: `${head} has no property ${unknown}.` };
    }
    const last = Math.max(...keys.map((key) => names.indexOf(key)));
    const fields = names.slice(0, last + 1);
    const gap = fields.find((field) => !keys.includes(field));
    if (gap) {
        return { ok: false, code: LEAF_VALUE_UNSUPPORTED, message: `Expression object is missing ${gap}.` };
    }
    return fields;
}
function untyped(scope) {
    return { ...scope, typeFqn: undefined, type: undefined };
}
function scopeOptions(scope) {
    return { registry: scope.registry, typeFqn: scope.typeFqn, type: scope.type };
}
function indexFields(typeFqn) {
    if (!typeFqn) {
        return undefined;
    }
    const head = typeFqn.split("(")[0]?.trim();
    return head ? INDEX_FIELDS[head] : undefined;
}
function tryFold(node) {
    switch (node.kind) {
        case "literal":
            return node.value;
        case "array": {
            const elements = [];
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
            const entries = {};
            for (const [key, child] of Object.entries(node.entries)) {
                const value = tryFold(child);
                if (value === undefined && !isNullLiteral(child)) {
                    return undefined;
                }
                entries[key] = value;
            }
            return entries;
        }
        case "binary":
            return foldBinary(node.operator, tryFold(node.left), tryFold(node.right));
        case "unary": {
            const operand = tryFold(node.operand);
            if (node.operator === "!") {
                return typeof operand === "boolean" ? !operand : undefined;
            }
            return typeof operand === "number" ? -operand : undefined;
        }
        case "conditional": {
            const test = tryFold(node.test);
            return typeof test === "boolean" ? tryFold(test ? node.consequent : node.alternate) : undefined;
        }
        case "index": {
            const target = tryFold(node.target);
            const index = tryFold(node.index);
            return Array.isArray(target) && typeof index === "number" ? target[index] : undefined;
        }
        case "call": {
            const args = node.args.map((arg) => tryFold(arg));
            if (args.some((arg) => typeof arg !== "number")) {
                return undefined;
            }
            return foldMath(node.callee, args);
        }
        default:
            return undefined;
    }
}
function foldBinary(operator, left, right) {
    if (operator === "&&" || operator === "||") {
        if (typeof left !== "boolean" || typeof right !== "boolean") {
            return undefined;
        }
        return operator === "&&" ? left && right : left || right;
    }
    if (operator === "==" || operator === "!=") {
        const scalar = (value) => typeof value === "number" || typeof value === "string" || typeof value === "boolean";
        if (!scalar(left) || !scalar(right)) {
            return undefined;
        }
        return operator === "==" ? left === right : left !== right;
    }
    if (typeof left !== "number" || typeof right !== "number") {
        return undefined;
    }
    switch (operator) {
        case "+":
            return left + right;
        case "-":
            return left - right;
        case "*":
            return left * right;
        case "/":
            return right === 0 ? undefined : left / right;
        case "%":
            return right === 0 ? undefined : left % right;
        case "<":
            return left < right;
        case ">":
            return left > right;
        case "<=":
            return left <= right;
        case ">=":
            return left >= right;
        default:
            return undefined;
    }
}
function isNullLiteral(node) {
    return node.kind === "literal" && node.value === null;
}
//# sourceMappingURL=lower.js.map