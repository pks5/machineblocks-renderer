import type { BlockDefinition, SourceLocation } from "@blockml/bom";
import type { RenderContext } from "@blockml/compiler";
import type { LowerError } from "./lower.js";
type Registry = RenderContext["session"]["typeRegistry"];
export declare const OPENSCAD_LANGUAGE = "org.blockml.bml.language.OpenSCAD";
export interface BeanBinding {
    typeFqn: string;
    scope: "local" | "context";
}
export type BeanScope = ReadonlyMap<string, BeanBinding>;
export interface ImplementationError {
    ok: false;
    code: string;
    message: string;
    source?: SourceLocation | undefined;
}
/**
 * Beans visible in `block`: context beans of the enclosing definitions, then
 * every bean bound in the block's effective compositions.
 */
export declare function beansIn(block: BlockDefinition, enclosing?: BeanScope, registry?: Registry): Map<string, BeanBinding>;
/**
 * OpenSCAD capability implementations used by one generated file.
 * Every function and module an implementation declares is prefixed with the
 * owning block's module name, so the capability formatValue on
 * a.b.Utils becomes mb__a__b__Utils__formatValue.
 */
export declare class ScadFunctions {
    private readonly registry;
    private readonly owners;
    constructor(registry: Registry);
    resolve(beans: BeanScope, bean: string, capability: string): {
        ok: true;
        functionName: string;
    } | LowerError;
    render(): {
        ok: true;
        text: string;
    } | ImplementationError;
    private implementationOwner;
}
export {};
//# sourceMappingURL=capabilities.d.ts.map