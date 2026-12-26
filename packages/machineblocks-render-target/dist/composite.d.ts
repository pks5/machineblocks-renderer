import type { BlockDefinition, TypeExpression } from "@blockml/bom";
import type { RenderContext, RenderOutput } from "@blockml/compiler";
import type { ValueCodec } from "./codec.js";
import { type ConfigPrelude } from "./config-set.js";
import { type CustomizerProjection } from "./customizer-rules.js";
import { type ScadValue } from "./scad-value.js";
type Registry = RenderContext["session"]["typeRegistry"];
export interface ReadyProperty {
    name: string;
    scad?: string;
    constant: boolean;
    native: boolean;
    deps: ReadonlySet<string>;
    type?: TypeExpression | undefined;
    /** Codec of the declared type. A constant scad is this codec applied to value. */
    codec?: ValueCodec;
    value?: ScadValue | undefined;
}
/** Data of the customizer section of a composite file. */
export interface CompositeSection {
    path: "composite";
    /** Properties of the main module in declaration order. */
    ready: ReadyProperty[];
    /** The ready properties the main call passes: the top-level variables. */
    passed: ReadyProperty[];
    projections: ReadonlyMap<string, CustomizerProjection>;
    config: ConfigPrelude;
}
/** The composite file and, on success, the section data it was written from. */
export declare function buildCompositeFile(block: BlockDefinition, outputRelativePath: string, outputBasePath: string, mbLibPath: string, registry: Registry, sourceRoot: string | undefined, configSet: string | undefined): {
    output: RenderOutput;
    section?: CompositeSection;
};
export declare function nativePropertyNames(registry: Registry): Set<string>;
export {};
//# sourceMappingURL=composite.d.ts.map