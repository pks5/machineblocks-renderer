import { type EnumOption, type ValueCodec } from "./codec.js";
import { type ScadValue } from "./scad-value.js";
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
export type Binding = DirectBinding | TypeSplitBinding | AxisVectorBinding | AxisComponentsBinding | SentinelToggleBinding;
export interface Assignment {
    variable: string;
    value: ScadValue;
}
export type BindingEncoded = {
    ok: true;
    assignments: Assignment[];
} | {
    ok: false;
    message: string;
};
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
export declare function encodeDefines(plan: BindingPlan, values: Readonly<Record<string, unknown>>, options?: EncodeDefinesOptions): EncodeDefinesResult;
/** Variables of a BML value under one binding, as the writer assigns them. */
export declare function encodeBinding(binding: Binding, value: unknown): BindingEncoded;
/** Visible variables of a binding, in file order. */
export declare function bindingVariables(binding: Binding): string[];
//# sourceMappingURL=binding.d.ts.map