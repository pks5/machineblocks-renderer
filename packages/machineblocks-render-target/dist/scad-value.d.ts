/** Structurally the same as RenderRequest.defines values of @machineblocks/scad-renderer. */
export type ScadValue = number | boolean | string | null | ScadValue[];
export declare function scadString(value: string): string;
/** SCAD literal of a value, as the writer prints it. */
export declare function formatScad(value: ScadValue): string;
/**
 * Value of one SCAD literal: a number, a double-quoted string, true, false,
 * undef, or a vector of those. Undefined for anything else, such as an expression.
 */
export declare function parseScadLiteral(text: string): ScadValue | undefined;
//# sourceMappingURL=scad-value.d.ts.map