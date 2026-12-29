import type { BlockDefinition, CompositionNode, CompositionTemplate } from "@blockml/bom";
import { type TypeRegistry } from "@blockml/framework";
export declare function compositionChildren(block: BlockDefinition, aggregationName: string, registry?: TypeRegistry): CompositionNode[];
/** The composition this target reads for `aggregationName`, inherited when the block does not author it. */
export declare function compositionTemplate(block: BlockDefinition, aggregationName: string, registry?: TypeRegistry): CompositionTemplate | undefined;
export declare function hasDirectives(block: BlockDefinition, registry?: TypeRegistry): boolean;
/** Compositions of every aggregation, each taken from the nearest declaring block. */
export declare function effectiveCompositions(block: BlockDefinition, registry: TypeRegistry): CompositionTemplate[];
//# sourceMappingURL=composition.d.ts.map