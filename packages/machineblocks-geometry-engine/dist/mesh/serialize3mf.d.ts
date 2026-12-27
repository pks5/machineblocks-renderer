import type { MeshModel, Serialize3mfOptions } from "./model.js";
/**
 * Writes a mesh as a 3MF package in millimetres. Vertices are deduplicated by position;
 * per-vertex colors become one `basematerials` color per triangle.
 */
export declare function serialize3mf(model: MeshModel, options?: Serialize3mfOptions): Uint8Array;
//# sourceMappingURL=serialize3mf.d.ts.map