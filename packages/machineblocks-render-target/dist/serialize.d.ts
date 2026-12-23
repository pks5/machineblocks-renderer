import type { LiteralValue, TypeExpression } from "@blockml/bom";
import { type TypeRegistry } from "@blockml/framework";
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
export declare function scadString(value: string): string;
/** Customizer JSON stores every value as a string. Strings stay unquoted. */
export declare function presetParameterValue(value: LiteralValue, options?: SerializeOptions): string | undefined;
export declare function serializeLiteral(value: LiteralValue, options?: SerializeOptions): string | undefined;
export declare function serializeTyped(value: unknown, options?: SerializeOptions): SerializeSuccess | SerializeFailure;
/** Property names of a struct, in declaration order. Undefined when the type is absent. */
export declare function structPropertyNames(fqn: string, registry: TypeRegistry): string[] | undefined;
/** Declared type of a struct property, with generic parameters substituted. */
export declare function structFieldType(ownerFqn: string, field: string, registry: TypeRegistry): {
    typeFqn?: string | undefined;
    type?: TypeExpression | undefined;
} | undefined;
/** Serialize one struct property the same way the struct writer does. */
export declare function serializeStructProperty(value: Record<string, unknown>, field: string, ownerFqn: string, registry: TypeRegistry): SerializeSuccess | SerializeFailure;
export interface EnumOption {
    id: string;
    token: string;
}
/** Members of an enum, in values order. Undefined when the type is not an enum. */
export declare function enumOptions(fqn: string, registry: TypeRegistry | undefined): EnumOption[] | undefined;
/** Customizer dropdown for a field whose whole value is one enum token. */
export declare function enumDropdown(type: TypeExpression | undefined, scad: string, registry: TypeRegistry | undefined): string | undefined;
//# sourceMappingURL=serialize.d.ts.map