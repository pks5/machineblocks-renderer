import type { BlockDefinition, TypeExpression } from "@blockml/bom";
import type { RenderContext, RenderOutput } from "@blockml/compiler";
import { type ConfigPrelude } from "./config-set.js";
import { type CustomizerProjection } from "./customizer-rules.js";
import type { ValueCodec } from "./codec.js";
import { type ScadValue } from "./scad-value.js";
type Registry = RenderContext["session"]["typeRegistry"];
export interface Slot {
    name: string;
    scad: string;
    constant: boolean;
    native: boolean;
    deps: ReadonlySet<string>;
    type?: TypeExpression | undefined;
    /** Codec of the declared type. A constant scad is this codec applied to value. */
    codec: ValueCodec;
    value?: ScadValue | undefined;
}
/** Data of the customizer section of a leaf file. */
export interface LeafSection {
    path: "leaf";
    /** Slots in file order. The constant ones are the top-level variables. */
    slots: Slot[];
    projections: ReadonlyMap<string, CustomizerProjection>;
    /** Slot name to the NativeBlock settings it reaches, directly or through derived slots. */
    feeds: ReadonlyMap<string, string[]>;
    config: ConfigPrelude;
}
/** The leaf file and, on success, the section data it was written from. */
export declare function buildLeafFile(block: BlockDefinition, outputRelativePath: string, outputBasePath: string, mbLibPath: string, registry: Registry, sourceRoot: string | undefined, configSet: string | undefined): {
    output: RenderOutput;
    section?: LeafSection;
};
export {};
//# sourceMappingURL=leaf.d.ts.map