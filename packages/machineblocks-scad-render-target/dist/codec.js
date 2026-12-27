import { formatScad } from "./scad-value.js";
export const UNTYPED = { kind: "scalar" };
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
/** The value the writer prints for a BML value of the codec's type. */
export function encodeValue(codec, value) {
    if (codec.kind === "union") {
        let failure = { ok: false, message: "Value matches no alternative of the union." };
        for (const alternative of codec.alternatives) {
            const attempt = encodeValue(alternative, value);
            if (attempt.ok) {
                return attempt;
            }
            failure = attempt;
        }
        return failure;
    }
    if (codec.kind === "list") {
        if (!Array.isArray(value)) {
            return fail("A list value must be an array.");
        }
        return encodeItems(value, codec.element);
    }
    if (codec.kind === "recursive") {
        return fail(`${codec.type} contains itself and cannot be written.`);
    }
    return encodeScalar(codec, value);
}
/** Short readable form of what a codec accepts, for messages. */
export function describeCodec(codec) {
    if (codec.kind === "union") {
        return codec.alternatives.map((alternative) => describeCodec(alternative)).join(" | ");
    }
    if (codec.kind === "list") {
        return `list of ${describeCodec(codec.element)}`;
    }
    if (codec.kind === "recursive") {
        return shortName(codec.type);
    }
    if (codec.enum) {
        return `${shortName(codec.type ?? "enum")} (${codec.enum.map((option) => option.id).join(", ")})`;
    }
    return codec.type ? shortName(codec.type) : "any value";
}
function shortName(fqn) {
    const segments = fqn.split(".");
    const last = segments[segments.length - 1] ?? fqn;
    const parent = segments[segments.length - 2] ?? "";
    return /^[A-Z]/.test(parent) ? `${parent}.${last}` : last;
}
function encodeScalar(codec, value) {
    const flag = value === "true" || value === true ? true : value === "false" || value === false ? false : undefined;
    if (flag !== undefined && codec.pinned !== undefined) {
        return flag === codec.pinned ? ok(flag) : fail(`${codec.type ?? "Constant"} only accepts ${String(codec.pinned)}.`);
    }
    if (flag !== undefined && codec.boolean) {
        return ok(flag);
    }
    if (typeof value === "boolean" || typeof value === "number") {
        return ok(value);
    }
    if (typeof value === "string") {
        return encodeString(codec, value);
    }
    if (Array.isArray(value)) {
        return encodeItems(value, UNTYPED);
    }
    if (!isRecord(value)) {
        return fail("Value cannot be serialized.");
    }
    return encodeStruct(codec, value);
}
function encodeString(codec, value) {
    if (codec.auto) {
        return value === "Auto" || value === "auto" ? ok("auto") : fail(`Auto does not accept ${value}.`);
    }
    if (codec.enum) {
        const option = codec.enum.find((candidate) => candidate.id === value);
        if (!option) {
            const ids = codec.enum.map((candidate) => candidate.id).join(", ");
            return fail(`Unknown enum member ${value} on ${codec.type ?? "enum"}. Expected one of: ${ids}.`);
        }
        return ok(option.token);
    }
    if (codec.color) {
        return ok(value);
    }
    if (codec.number) {
        return NUMERIC_TEXT.test(value.trim()) ? ok(Number(value)) : fail(`${value} is not a number.`);
    }
    return ok(value);
}
function encodeStruct(codec, value) {
    const shape = codec.shape;
    if (shape?.kind === "wallGap") {
        return encodeWallGap(shape.face, value);
    }
    if (shape?.kind === "selectiveGrid") {
        return encodeFields(value, shape.fields);
    }
    if (shape?.kind === "faceMapXY") {
        return encodeFace4(value);
    }
    if (shape?.kind === "faceMapXYZ") {
        return encodeFace6(value);
    }
    if (shape?.kind === "axisXYZ") {
        return encodeAxisXYZ(value);
    }
    if (shape?.kind === "vector") {
        return encodeFields(value, shape.vectorFields.map((name) => ({ name, codec: UNTYPED })));
    }
    if (codec.color && typeof value.hex === "string") {
        return ok(value.hex);
    }
    const declared = codec.fields;
    if (declared && declared.length > 0) {
        const last = Math.max(0, ...declared.map((field, index) => (field.name in value ? index : -1)));
        return encodeFields(value, declared.slice(0, last + 1));
    }
    if (typeof value.x === "number" && typeof value.y === "number" && typeof value.z === "number") {
        return encodeFields(value, TRIPLE.map((name) => ({ name, codec: UNTYPED })));
    }
    return fail(`Struct ${codec.type ?? "value"} cannot be serialized.`);
}
function encodeItems(items, element) {
    const values = [];
    for (const item of items) {
        const written = encodeValue(element, item);
        if (!written.ok) {
            return written;
        }
        values.push(written.value);
    }
    return ok(values);
}
function encodeFields(value, fields) {
    const values = [];
    for (const field of fields) {
        if (!(field.name in value)) {
            return fail(`Struct is missing ${field.name}.`);
        }
        const written = encodeValue(field.codec, value[field.name]);
        if (!written.ok) {
            return written;
        }
        values.push(written.value);
    }
    return ok(values);
}
function encodeAxisXYZ(value) {
    const parts = [];
    for (const field of TRIPLE) {
        if (!(field in value)) {
            return fail(`AxisXYZ is missing ${field}.`);
        }
        const written = encodeValue(UNTYPED, value[field]);
        if (!written.ok) {
            return written;
        }
        parts.push(written.value);
    }
    const [x, y, z] = parts;
    if (same(x, y) && same(y, z)) {
        return ok(x);
    }
    if (same(x, y)) {
        return ok([x, z]);
    }
    return ok([x, y, z]);
}
function encodeFace4(value) {
    const written = faceParts(value, FACE4);
    if (!written.ok) {
        return written;
    }
    const [xNeg, xPos, yNeg, yPos] = written.parts;
    if (same(xNeg, xPos) && same(yNeg, yPos) && same(xNeg, yNeg)) {
        return ok(xNeg);
    }
    if (same(xNeg, xPos) && same(yNeg, yPos)) {
        return ok([xNeg, yNeg]);
    }
    return ok([xNeg, xPos, yNeg, yPos]);
}
function encodeFace6(value) {
    const extra = Object.keys(value).filter((key) => !FACE6.includes(key));
    const missing = FACE6.filter((key) => !(key in value));
    if (extra.length > 0 || missing.length > 0) {
        return encodeFacePairs(value);
    }
    const written = faceParts(value, FACE6);
    return written.ok ? ok(written.parts) : written;
}
function encodeFacePairs(value) {
    const pairs = [];
    for (const [key, raw] of Object.entries(value)) {
        const written = encodeValue(UNTYPED, raw);
        if (!written.ok) {
            return written;
        }
        pairs.push([FACE_TOKEN[key] ?? key, written.value]);
    }
    return ok(pairs);
}
function faceParts(value, fields) {
    const parts = [];
    for (const field of fields) {
        if (!(field in value)) {
            return fail(`Face map is missing ${field}.`);
        }
        const written = encodeValue(UNTYPED, value[field]);
        if (!written.ok) {
            return written;
        }
        parts.push(written.value);
    }
    return { ok: true, parts };
}
function encodeWallGap(faceCodec, value) {
    if (!("face" in value)) {
        return fail("WallGap is missing face.");
    }
    const face = encodeValue(faceCodec, value.face);
    if (!face.ok) {
        return face;
    }
    const lenRaw = value.len ?? value.length;
    const posRaw = value.pos ?? value.position;
    const lenIsFull = lenRaw === "full" || lenRaw === "Full" || lenRaw === undefined;
    if (lenIsFull && (posRaw === undefined || posRaw === 0)) {
        return ok([face.value]);
    }
    const pos = posRaw === undefined ? ok(0) : encodeValue(UNTYPED, posRaw);
    if (!pos.ok) {
        return pos;
    }
    if (lenIsFull) {
        return ok([face.value, pos.value]);
    }
    const len = encodeValue(UNTYPED, lenRaw);
    if (!len.ok) {
        return len;
    }
    return ok([face.value, pos.value, len.value]);
}
/** Two components are the same when the writer prints them the same. */
function same(left, right) {
    return formatScad(left) === formatScad(right);
}
function ok(value) {
    return { ok: true, value };
}
function fail(message) {
    return { ok: false, message };
}
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
//# sourceMappingURL=codec.js.map