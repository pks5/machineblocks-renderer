import { formatFloat32, meshCorners } from "./meshCorners.js";
const DEFAULT_HEADER = "Binary STL written by @machineblocks/geometry-engine";
/**
 * Writes a mesh as STL (binary by default). Facet normals follow the triangle orientation;
 * zero-area triangles are skipped.
 */
export function serializeStl(model, options = {}) {
    const { positions } = model;
    const corners = meshCorners(model);
    const triangleCount = corners.length / 3;
    const kept = new Uint32Array(triangleCount);
    const normals = new Float32Array(triangleCount * 3);
    let count = 0;
    for (let t = 0; t < triangleCount; t++) {
        const a = corners[t * 3] * 3, b = corners[t * 3 + 1] * 3, c = corners[t * 3 + 2] * 3;
        const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
        const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const length = Math.hypot(nx, ny, nz);
        if (!(length > 0) || !Number.isFinite(length))
            continue;
        normals[count * 3] = nx / length;
        normals[count * 3 + 1] = ny / length;
        normals[count * 3 + 2] = nz / length;
        kept[count++] = t;
    }
    const vertex = (t, k) => corners[kept[t] * 3 + k] * 3;
    if (options.format === "ascii") {
        const name = (options.name ?? "model").replace(/[\x00-\x1f\x7f]+/g, " ").trim();
        const lines = [`solid ${name}`];
        const f = formatFloat32;
        for (let t = 0; t < count; t++) {
            lines.push(`  facet normal ${f(normals[t * 3])} ${f(normals[t * 3 + 1])} ${f(normals[t * 3 + 2])}`, "    outer loop");
            for (let k = 0; k < 3; k++) {
                const o = vertex(t, k);
                lines.push(`      vertex ${f(positions[o])} ${f(positions[o + 1])} ${f(positions[o + 2])}`);
            }
            lines.push("    endloop", "  endfacet");
        }
        lines.push(`endsolid ${name}`, "");
        return new TextEncoder().encode(lines.join("\n"));
    }
    const bytes = new Uint8Array(84 + count * 50);
    const view = new DataView(bytes.buffer);
    writeHeader(bytes, options.name);
    view.setUint32(80, count, true);
    for (let t = 0; t < count; t++) {
        const base = 84 + t * 50;
        for (let i = 0; i < 3; i++)
            view.setFloat32(base + i * 4, normals[t * 3 + i], true);
        for (let k = 0; k < 3; k++) {
            const o = vertex(t, k);
            for (let i = 0; i < 3; i++)
                view.setFloat32(base + 12 + k * 12 + i * 4, positions[o + i], true);
        }
    }
    return bytes;
}
/** Up to 80 ASCII bytes; a header starting with `solid` would make readers expect ASCII STL. */
function writeHeader(bytes, name) {
    let header = name === undefined ? DEFAULT_HEADER : name.replace(/[^\x20-\x7e]/g, "?");
    if (/^\s*solid/i.test(header))
        header = `STL ${header}`;
    for (let i = 0; i < Math.min(header.length, 80); i++)
        bytes[i] = header.charCodeAt(i);
}
//# sourceMappingURL=serializeStl.js.map