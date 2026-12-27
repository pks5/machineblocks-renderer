/**
 * Validates a model and returns the vertex index of every triangle corner: `indices` when
 * present, otherwise consecutive vertices.
 */
export function meshCorners(model) {
    const { positions, indices, colors } = model;
    if (positions.length % 3 !== 0)
        throw new RangeError("MeshModel.positions must hold 3 values per vertex.");
    const vertexCount = positions.length / 3;
    if (colors && colors.length !== vertexCount * 4) {
        throw new RangeError("MeshModel.colors must hold 4 values per vertex.");
    }
    if (indices) {
        if (indices.length % 3 !== 0)
            throw new RangeError("MeshModel.indices must hold 3 values per triangle.");
        for (let i = 0; i < indices.length; i++) {
            if (indices[i] >= vertexCount)
                throw new RangeError(`MeshModel.indices[${i}] is out of range.`);
        }
        return indices;
    }
    if (vertexCount % 3 !== 0)
        throw new RangeError("MeshModel.positions must hold 9 values per triangle without indices.");
    const corners = new Uint32Array(vertexCount);
    for (let i = 0; i < vertexCount; i++)
        corners[i] = i;
    return corners;
}
/** Shortest decimal text that reads back as the same 32-bit float. */
export function formatFloat32(value) {
    const single = Math.fround(value);
    const plain = String(single);
    if (plain.length <= 8)
        return plain;
    for (let precision = 6; precision < 9; precision++) {
        const candidate = Number(single.toPrecision(precision));
        if (Math.fround(candidate) === single)
            return String(candidate);
    }
    return String(Number(single.toPrecision(9)));
}
//# sourceMappingURL=meshCorners.js.map