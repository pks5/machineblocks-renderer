import type { MeshModel, SerializeStlOptions } from "./model.js";
/**
 * Writes a mesh as STL (binary by default). Facet normals follow the triangle orientation;
 * zero-area triangles are skipped.
 */
export declare function serializeStl(model: MeshModel, options?: SerializeStlOptions): Uint8Array;
//# sourceMappingURL=serializeStl.d.ts.map