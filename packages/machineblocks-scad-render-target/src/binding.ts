import { describeCodec, encodeValue, type EnumOption, type ValueCodec } from "./codec.js";
import { formatScad, type ScadValue } from "./scad-value.js";

/** One visible field of a projection. */
export interface BindingField {
  variable: string;
  /** Struct field or axis the variable holds. */
  field: string;
  /** Customizer comment above the variable. */
  description?: string;
  /** Codec of the struct field. TypeSplit only. */
  codec?: ValueCodec;
}

export interface DirectBinding {
  kind: "direct";
  variable: string;
  codec: ValueCodec;
}

export interface TypeSplitBinding {
  kind: "typeSplit";
  type: string;
  group: string;
  range: string;
  hidden: string;
  fields: BindingField[];
}

export interface AxisVectorBinding {
  kind: "axisVector";
  variable: string;
  axes: string[];
}

export interface AxisComponentsBinding {
  kind: "axisComponents";
  element: "boolean" | "enum";
  options?: EnumOption[];
  hidden: string;
  fields: BindingField[];
}

export interface SentinelToggleBinding {
  kind: "sentinelToggle";
  checkbox: string;
  variable: string;
  hidden: string;
  checkboxSelects: "sentinel" | "value";
  sentinelType: string;
  sentinel: ValueCodec;
  sentinelValue: ScadValue;
  valueType: string;
  valueKind: "number" | "string" | "boolean";
  value: ValueCodec;
  inactiveDefault: ScadValue;
}

/** Target variables and projection of one bound property. Registry-free. */
export type Binding =
  | DirectBinding
  | TypeSplitBinding
  | AxisVectorBinding
  | AxisComponentsBinding
  | SentinelToggleBinding;

export interface Assignment {
  variable: string;
  value: ScadValue;
}

export type BindingEncoded = { ok: true; assignments: Assignment[] } | { ok: false; message: string };

export type BindingStatus = "bound" | "derived" | "notEmitted" | "unsupported";

export interface PropertyBinding {
  name: string;
  status: BindingStatus;
  /** FQN of the block that declares the effective member. */
  declaredBy: string;
  typeFqn?: string;
  /** Default BML value in authored JSON form, when the effective value is a literal. */
  value?: unknown;
  /** BML expression of a derived property. */
  expression?: string;
  /** Why the property is not bound. */
  reason?: string;
  binding?: Binding;
  /** Top-level assignments of a bound property as the file writes them. */
  defaults?: Record<string, ScadValue>;
  /** Leaf path: NativeBlock settings this property reaches. */
  feeds?: string[];
}

export interface PlanVariable {
  name: string;
  value: ScadValue;
  source: "config" | "native" | "property";
}

export interface PlanProfile {
  /** bml:id of the ConfigProfile. */
  id: string;
  name?: string;
}

/** The ConfigSet resolved for the file and its selectable profiles. */
export interface PlanConfig {
  configSet: string;
  /** Declaration order. */
  profiles: PlanProfile[];
  /** Profile the file uses without an override. */
  defaultProfile: string;
  /** Renderer target of the profile choice, configProfile for SCAD. Editors do not read it. */
  variable: string;
}

export interface BindingPlan {
  version: 1;
  block: string;
  path: "leaf" | "composite";
  /** Absent for a file that uses no ConfigSet. */
  config?: PlanConfig;
  properties: PropertyBinding[];
  variables: PlanVariable[];
}

export interface EncodeDefinesOptions {
  /** Id of a profile in plan.config.profiles. */
  configProfile?: string;
}

export interface IgnoredValue {
  property: string;
  status: Exclude<BindingStatus, "bound"> | "unknown";
  reason: string;
}

export interface ValueError {
  /** property for a value in values; config for the configProfile option. */
  source: "property" | "config";
  /** Property name, or configProfile, the option name, when source is config. */
  property: string;
  message: string;
}

export interface EncodeDefinesResult {
  defines: Record<string, ScadValue>;
  ignored: IgnoredValue[];
  errors: ValueError[];
}

/**
 * Defines for the changed properties. values maps a property name to its BML
 * value in authored JSON form, as LiteralValue.value holds it.
 */
export function encodeDefines(
  plan: BindingPlan,
  values: Readonly<Record<string, unknown>>,
  options: EncodeDefinesOptions = {},
): EncodeDefinesResult {
  const defines: Record<string, ScadValue> = {};
  const ignored: IgnoredValue[] = [];
  const errors: ValueError[] = [];
  if (options.configProfile !== undefined) {
    const profile = options.configProfile;
    if (!plan.config) {
      errors.push({ source: "config", property: "configProfile", message: `configProfile: ${plan.block} uses no ConfigSet.` });
    } else if (!plan.config.profiles.some((candidate) => candidate.id === profile)) {
      const known = plan.config.profiles.map((candidate) => candidate.id).join(", ");
      errors.push({
        source: "config",
        property: "configProfile",
        message: `configProfile: ${plan.config.configSet} has no profile ${profile}. Expected one of: ${known}.`,
      });
    } else {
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
export function encodeBinding(binding: Binding, value: unknown): BindingEncoded {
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
export function bindingVariables(binding: Binding): string[] {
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

function encodeDirect(binding: DirectBinding, value: unknown): BindingEncoded {
  const encoded = encodeValue(binding.codec, value);
  if (encoded.ok) {
    return assigned([{ variable: binding.variable, value: encoded.value }]);
  }
  if (binding.codec.kind === "union") {
    return fail(`${shown(value)} fits none of ${describeCodec(binding.codec)}.`);
  }
  return encoded;
}

function encodeTypeSplit(binding: TypeSplitBinding, value: unknown): BindingEncoded {
  if (!isRecord(value)) {
    return fail(`Expected an object with ${binding.fields.map((field) => field.field).join(", ")}.`);
  }
  const assignments: Assignment[] = [];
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

function encodeAxisVector(binding: AxisVectorBinding, value: unknown): BindingEncoded {
  if (typeof value === "number") {
    return assigned([{ variable: binding.variable, value: binding.axes.map(() => value) }]);
  }
  if (isRecord(value)) {
    const parts: number[] = [];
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

function encodeAxisComponents(binding: AxisComponentsBinding, value: unknown): BindingEncoded {
  const one = (component: unknown): ScadValue | undefined => {
    if (binding.element === "boolean") {
      return typeof component === "boolean" ? component : undefined;
    }
    if (typeof component !== "string") {
      return undefined;
    }
    return binding.options?.find((option) => option.id === component || option.token === component)?.token;
  };
  const expected =
    binding.element === "boolean" ? "a boolean" : `one of ${(binding.options ?? []).map((option) => option.id).join(", ")}`;
  if (!isRecord(value)) {
    const literal = one(value);
    if (literal === undefined) {
      return fail(`Expected ${expected}, or one per axis.`);
    }
    return assigned(binding.fields.map((field) => ({ variable: field.variable, value: literal })));
  }
  const assignments: Assignment[] = [];
  for (const field of binding.fields) {
    const literal = one(value[field.field]);
    if (literal === undefined) {
      return fail(`Axis ${field.field} must be ${expected}.`);
    }
    assignments.push({ variable: field.variable, value: literal });
  }
  return assigned(assignments);
}

function encodeSentinel(binding: SentinelToggleBinding, value: unknown): BindingEncoded {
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

function shown(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

function assigned(assignments: Assignment[]): BindingEncoded {
  return { ok: true, assignments };
}

function fail(message: string): { ok: false; message: string } {
  return { ok: false, message };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
