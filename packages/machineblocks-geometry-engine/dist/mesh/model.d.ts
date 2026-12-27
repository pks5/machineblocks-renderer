/**
 * com.machineblocks.bml.geometry.type.MeshModel: triangle mesh in a right-handed, Z-up
 * coordinate system, in millimetres. Without `indices`, `positions` holds non-indexed
 * triangles (9 floats each).
 */
export interface MeshModel {
    positions: Float32Array;
    indices?: Uint32Array;
    /** RGBA per vertex, components in 0..1, sRGB color space. */
    colors?: Float32Array;
    normals?: Float32Array;
}
/** com.machineblocks.bml.geometry.type.SerializeStlOptions */
export interface SerializeStlOptions {
    /** Default: `"binary"`. */
    format?: "binary" | "ascii";
    /** ASCII: solid name. Binary: header text (ASCII, up to 80 bytes). */
    name?: string;
}
/** Metadata names defined by the 3MF Core Specification. */
export type ThreeMfMetadataName = "Title" | "Designer" | "Description" | "Copyright" | "LicenseTerms" | "Rating" | "CreationDate" | "ModificationDate" | "Application";
/** com.machineblocks.bml.geometry.type.Serialize3mfOptions */
export interface Serialize3mfOptions {
    /** `name` attribute of the mesh object. */
    objectName?: string;
    /** Shorthand for `metadata.Title`. */
    title?: string;
    metadata?: Partial<Record<ThreeMfMetadataName, string>>;
}
//# sourceMappingURL=model.d.ts.map