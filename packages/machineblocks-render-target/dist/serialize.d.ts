import type { LiteralValue, TypeExpression } from "@blockml/bom";
import { type TypeRegistry } from "@blockml/framework";
import { type EnumOption, type ValueCodec } from "./codec.js";
import { type ScadValue } from "./scad-value.js";
export { scadString } from "./scad-value.js";
export type { EnumOption } from "./codec.js";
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
export declare function isIdentifier(raw: string): boolean;
/** Customizer JSON stores every value as a string. Strings stay unquoted. */
export declare function presetParameterValue(value: LiteralValue, options?: SerializeOptions): string | undefined;
export declare function serializeLiteral(value: LiteralValue, options?: SerializeOptions): string | undefined;
export declare function serializeTyped(value: unknown, options?: SerializeOptions): SerializeSuccess | SerializeFailure;
/** Codec of the type serializeTyped writes with the same options. */
export declare function compileCodec(options?: SerializeOptions): ValueCodec;
/** Codec of a literal, the one serializeLiteral writes with the same options. */
export declare function literalCodec(value: LiteralValue, options?: SerializeOptions): ValueCodec;
/** What serializeLiteral writes, with the codec and the value before printing. */
export declare function encodeLiteral(value: LiteralValue, options?: SerializeOptions): {
    ok: true;
    codec: ValueCodec;
    value: ScadValue;
    scad: string;
} | SerializeFailure;
/** Codec of one struct property, the one serializeStructProperty writes with. */
export declare function structFieldCodec(ownerFqn: string, field: string, registry: TypeRegistry): ValueCodec;
/** Property names of a struct, in declaration order. Undefined when the type is absent. */
export declare function structPropertyNames(fqn: string, registry: TypeRegistry): string[] | undefined;
/** Declared type of a struct property, with generic parameters substituted. */
export declare function structFieldType(ownerFqn: string, field: string, registry: TypeRegistry): {
    typeFqn?: string | undefined;
    type?: TypeExpression | undefined;
} | undefined;
/** Serialize one struct property the same way the struct writer does. */
export declare function serializeStructProperty(value: Record<string, unknown>, field: string, ownerFqn: string, registry: TypeRegistry): SerializeSuccess | SerializeFailure;
/** Members of an enum, in values order. Undefined when the type is not an enum. */
export declare function enumOptions(fqn: string, registry: TypeRegistry | undefined): EnumOption[] | undefined;
/** Customizer dropdown for a field whose whole value is one enum token. */
export declare function enumDropdown(type: TypeExpression | undefined, scad: string, registry: TypeRegistry | undefined): string | undefined;
//# sourceMappingURL=serialize.d.ts.map