import type { MeshModel } from "./model.js";
/**
 * Validates a model and returns the vertex index of every triangle corner: `indices` when
 * present, otherwise consecutive vertices.
 */
export declare function meshCorners(model: MeshModel): Uint32Array;
/** Shortest decimal text that reads back as the same 32-bit float. */
export declare function formatFloat32(value: number): string;
//# sourceMappingURL=meshCorners.d.ts.map