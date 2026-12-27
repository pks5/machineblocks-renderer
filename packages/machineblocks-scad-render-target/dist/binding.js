import { describeCodec, encodeValue } from "./codec.js";
import { formatScad } from "./scad-value.js";
/**
 * Defines for the changed properties. values maps a property name to its BML
 * value in authored JSON form, as LiteralValue.value holds it.
 */
export function encodeDefines(plan, values, options = {}) {
    const defines = {};
    const ignored = [];
    const errors = [];
    if (options.configProfile !== undefined) {
        const profile = options.configProfile;
        if (!plan.config) {
            errors.push({ source: "config", property: "configProfile", message: `configProfile: ${plan.block} uses no ConfigSet.` });
        }
        else if (!plan.config.profiles.some((candidate) => candidate.id === profile)) {
            const known = plan.config.profiles.map((candidate) => candidate.id).join(", ");
            errors.push({
                source: "config",
                property: "configProfile",
                message: `configProfile: ${plan.config.configSet} has no profile ${profile}. Expected one of: ${known}.`,
            });
        }
        else {
            defines[plan.config.variable] = profile;
        }
    }
    for (const [property, value] of Object.entries(values)) {
        const entry = plan.properties.find((candidate) => candidate.name === property);
        if (!entry) {
            ignored.push({ property, status: "unknown", reason: `${plan.block} has no property ${property}.` });
            continue;
        }
        if (entry.status !== "bound" || !entry.binding) {
            ignored.push({
                property,
                status: entry.status === "bound" ? "unsupported" : entry.status,
                reason: entry.reason ?? "The property has no binding.",
            });
            continue;
        }
        if (value === undefined) {
            errors.push({ source: "property", property, message: `${property}: no value.` });
            continue;
        }
        const encoded = encodeBinding(entry.binding, value);
        if (!encoded.ok) {
            errors.push({ source: "property", property, message: `${property}: ${encoded.message}` });
            continue;
        }
        for (const assignment of encoded.assignments) {
            defines[assignment.variable] = assignment.value;
        }
    }
    return { defines, ignored, errors };
}
/** Variables of a BML value under one binding, as the writer assigns them. */
export function encodeBinding(binding, value) {
    switch (binding.kind) {
        case "direct":
            return encodeDirect(binding, value);
        case "typeSplit":
            return encodeTypeSplit(binding, value);
        case "axisVector":
            return encodeAxisVector(binding, value);
        case "axisComponents":
            return encodeAxisComponents(binding, value);
        case "sentinelToggle":
            return encodeSentinel(binding, value);
    }
}
/** Visible variables of a binding, in file order. */
export function bindingVariables(binding) {
    switch (binding.kind) {
        case "direct":
        case "axisVector":
            return [binding.variable];
        case "typeSplit":
        case "axisComponents":
            return binding.fields.map((field) => field.variable);
        case "sentinelToggle":
            return [binding.checkbox, binding.variable];
    }
}
function encodeDirect(binding, value) {
    const encoded = encodeValue(binding.codec, value);
    if (encoded.ok) {
        return assigned([{ variable: binding.variable, value: encoded.value }]);
    }
    if (binding.codec.kind === "union") {
        return fail(`${shown(value)} fits none of ${describeCodec(binding.codec)}.`);
    }
    return encoded;
}
function encodeTypeSplit(binding, value) {
    if (!isRecord(value)) {
        return fail(`Expected an object with ${binding.fields.map((field) => field.field).join(", ")}.`);
    }
    const assignments = [];
    for (const field of binding.fields) {
        if (!(field.field in value) || !field.codec) {
            return fail(`Struct is missing ${field.field}.`);
        }
        const encoded = encodeValue(field.codec, value[field.field]);
        if (!encoded.ok) {
            return fail(`${field.field}: ${encoded.message}`);
        }
        assignments.push({ variable: field.variable, value: encoded.value });
    }
    return assigned(assignments);
}
function encodeAxisVector(binding, value) {
    if (typeof value === "number") {
        return assigned([{ variable: binding.variable, value: binding.axes.map(() => value) }]);
    }
    if (isRecord(value)) {
        const parts = [];
        for (const axis of binding.axes) {
            const component = value[axis];
            if (typeof component !== "number") {
                return fail(`Axis ${axis} must be a number.`);
            }
            parts.push(component);
        }
        return assigned([{ variable: binding.variable, value: parts }]);
    }
    return fail(`Expected a number or {${binding.axes.join(", ")}} of numbers.`);
}
function encodeAxisComponents(binding, value) {
    const one = (component) => {
        if (binding.element === "boolean") {
            return typeof component === "boolean" ? component : undefined;
        }
        if (typeof component !== "string") {
            return undefined;
        }
        return binding.options?.find((option) => option.id === component || option.token === component)?.token;
    };
    const expected = binding.element === "boolean" ? "a boolean" : `one of ${(binding.options ?? []).map((option) => option.id).join(", ")}`;
    if (!isRecord(value)) {
        const literal = one(value);
        if (literal === undefined) {
            return fail(`Expected ${expected}, or one per axis.`);
        }
        return assigned(binding.fields.map((field) => ({ variable: field.variable, value: literal })));
    }
    const assignments = [];
    for (const field of binding.fields) {
        const literal = one(value[field.field]);
        if (literal === undefined) {
            return fail(`Axis ${field.field} must be ${expected}.`);
        }
        assignments.push({ variable: field.variable, value: literal });
    }
    return assigned(assignments);
}
function encodeSentinel(binding, value) {
    const sentinel = encodeValue(binding.sentinel, value);
    const sentinelHit = sentinel.ok && formatScad(sentinel.value) === formatScad(binding.sentinelValue);
    const valueHit = typeof value === binding.valueKind && !sentinelHit;
    if (!sentinelHit && !valueHit) {
        return fail(`Expected ${describeCodec(binding.sentinel)} or a ${binding.valueKind}.`);
    }
    const checked = binding.checkboxSelects === "sentinel" ? sentinelHit : !sentinelHit;
    let field = binding.inactiveDefault;
    if (valueHit) {
        const encoded = encodeValue(binding.value, value);
        if (!encoded.ok) {
            return encoded;
        }
        field = encoded.value;
    }
    return assigned([
        { variable: binding.checkbox, value: checked },
        { variable: binding.variable, value: field },
    ]);
}
function shown(value) {
    try {
        return JSON.stringify(value) ?? String(value);
    }
    catch {
        return String(value);
    }
}
function assigned(assignments) {
    return { ok: true, assignments };
}
function fail(message) {
    return { ok: false, message };
}
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
//# sourceMappingURL=binding.js.map