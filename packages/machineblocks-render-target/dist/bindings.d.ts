import type { BlockDefinition } from "@blockml/bom";
import type { RenderContext } from "@blockml/compiler";
import { type BindingPlan } from "./binding.js";
type Registry = RenderContext["session"]["typeRegistry"];
export interface CustomizerBindingsOptions {
    /** ConfigSet FQN, the configSet target option. */
    configSet?: string;
    /** Absolute path of the block's BML file, used to find the source root. */
    sourceFilePath?: string;
}
export type CustomizerBindingsResult = {
    ok: true;
    plan: BindingPlan;
} | {
    ok: false;
    code: string;
    message: string;
};
/**
 * Binding plan of a block on the block path. Runs the same build as the
 * writer and reads the customizer section data it produced.
 */
export declare function customizerBindings(block: BlockDefinition, registry: Registry, options?: CustomizerBindingsOptions): CustomizerBindingsResult;
export {};
//# sourceMappingURL=bindings.d.ts.map