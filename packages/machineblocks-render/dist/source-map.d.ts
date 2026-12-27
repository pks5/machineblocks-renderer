import type { BlockDefinition } from "@blockml/bom";
export declare function encodeVlq(value: number): string;
/** One mappings group per generated line, all pointing at the block definition. */
export declare function sourceMapFor(content: string, filename: string, block: BlockDefinition): string;
/** The generated file followed by its .map file. Hosts write only path and content. */
export declare function withSourceMap(block: BlockDefinition, file: {
    path: string;
    content: string;
}): {
    path: string;
    content: string;
}[];
//# sourceMappingURL=source-map.d.ts.map