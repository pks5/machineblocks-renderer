import type { BlockDefinition, PropertyDefinition } from "@blockml/bom";
import type { RenderContext } from "@blockml/compiler";
type Registry = RenderContext["session"]["typeRegistry"];
/**
 * Properties the writer emits: local declarations, plus inherited properties
 * with a value that a domain ancestor declares. Block and CompositeBlock
 * layout properties stay on the wrapper getters unless this block declares them.
 */
export declare function renderProperties(block: BlockDefinition, registry: Registry): PropertyDefinition[];
export {};
//# sourceMappingURL=effective.d.ts.map