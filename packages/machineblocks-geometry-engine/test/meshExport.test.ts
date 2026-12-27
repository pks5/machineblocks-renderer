import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { serialize3mf, serializeStl, type MeshModel } from "@machineblocks/geometry-engine";
import { crc32 } from "../src/mesh/zip.js";

/** A unit cube with 8 shared vertices, outward-facing triangles and one red top face. */
function indexedCube(): MeshModel {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1]);
  const indices = new Uint32Array([
    0,
    2,
    1,
    0,
    3,
    2, // bottom
    4,
    5,
    6,
    4,
    6,
    7, // top
    0,
    1,
    5,
    0,
    5,
    4, // front
    2,
    3,
    7,
    2,
    7,
    6, // back
    1,
    2,
    6,
    1,
    6,
    5, // right
    3,
    0,
    4,
    3,
    4,
    7, // left
  ]);
  return { positions, indices };
}

/** The same cube as non-indexed triangles with per-face colors, two triangles per face. */
const COLORED_CUBE = ((): MeshModel => {
  const { positions, indices } = indexedCube();
  const yellow = [249 / 255, 215 / 255, 44 / 255, 1],
    red = [1, 0, 0, 1],
    blue = [0, 0, 1, 128 / 255];
  const faceColors = [yellow, red, yellow, yellow, yellow, blue];
  const corners = Array.from(indices!);
  return {
    positions: new Float32Array(corners.flatMap((v) => Array.from(positions.slice(v * 3, v * 3 + 3)))),
    colors: new Float32Array(corners.flatMap((_, i) => faceColors[Math.floor(i / 6)]!)),
  };
})();

/** Reads the STL files serializeStl writes. */
function parseStl(data: Uint8Array): MeshModel {
  const text = new TextDecoder().decode(data);
  if (text.startsWith("solid")) {
    const numbers = [...text.matchAll(/vertex (\S+) (\S+) (\S+)/g)].flatMap((m) => [
      Number(m[1]),
      Number(m[2]),
      Number(m[3]),
    ]);
    return { positions: new Float32Array(numbers) };
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const positions = new Float32Array(view.getUint32(80, true) * 9);
  for (let i = 0; i < positions.length; i++) {
    positions[i] = view.getFloat32(84 + Math.floor(i / 9) * 50 + 12 + (i % 9) * 4, true);
  }
  return { positions };
}

function trianglesOf(model: MeshModel): number[][] {
  const corners = model.indices ?? Array.from({ length: model.positions.length / 3 }, (_, i) => i);
  const result: number[][] = [];
  for (let t = 0; t < corners.length; t += 3) {
    result.push(
      [0, 1, 2].flatMap((k) => Array.from(model.positions.slice(corners[t + k] * 3, corners[t + k] * 3 + 3))),
    );
  }
  return result;
}

function unpack(bytes: Uint8Array): Record<string, string> {
  return Object.fromEntries(Object.entries(unzipSync(bytes)).map(([name, data]) => [name, strFromU8(data)]));
}

function parseModelXml(xml: string) {
  const attributes = (tag: string) =>
    [...xml.matchAll(new RegExp(`<${tag}\\s([^>]*?)/?>`, "g"))].map((m) =>
      Object.fromEntries([...m[1].matchAll(/(\w+)="([^"]*)"/g)].map(([, k, v]) => [k, v])),
    );
  return {
    model: attributes("model")[0],
    object: attributes("object")[0],
    vertices: attributes("vertex").map((v) => [Number(v.x), Number(v.y), Number(v.z)]),
    triangles: attributes("triangle"),
    bases: attributes("base"),
  };
}

describe("serializeStl", () => {
  it("round-trips indexed and non-indexed models through parseStl (binary and ASCII)", () => {
    const indexed = indexedCube();
    const expected = trianglesOf(indexed);
    for (const model of [indexed, COLORED_CUBE]) {
      for (const format of ["binary", "ascii"] as const) {
        const bytes = serializeStl(model, { format });
        expect(trianglesOf(parseStl(bytes)).sort()).toEqual(trianglesOf(model).sort());
      }
    }
    expect(trianglesOf(parseStl(serializeStl(indexed)))).toEqual(expected);
  });

  it("writes binary STL by default with facet normals from the winding", () => {
    const bytes = serializeStl(indexedCube());
    const view = new DataView(bytes.buffer);
    expect(bytes.length).toBe(84 + 12 * 50);
    expect(view.getUint32(80, true)).toBe(12);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).not.toBe("solid");
    const firstNormal = [0, 1, 2].map((i) => view.getFloat32(84 + i * 4, true));
    expect(firstNormal).toEqual([0, 0, -1]);
    const topNormal = [0, 1, 2].map((i) => view.getFloat32(84 + 2 * 50 + i * 4, true));
    expect(topNormal).toEqual([0, 0, 1]);
  });

  it("keeps 32-bit coordinates exactly in ASCII", () => {
    const positions = new Float32Array([0.1, -2.5e-7, 123456.789, 1 / 3, 0, 0, 0, 1e10, 7]);
    const text = new TextDecoder().decode(serializeStl({ positions }, { format: "ascii", name: "part\nname" }));
    expect(text.startsWith("solid part name\n")).toBe(true);
    expect(text).toContain("vertex 0.1 -2.5e-7 123456.79");
    expect(Array.from(parseStl(new TextEncoder().encode(text)).positions)).toEqual(Array.from(positions));
  });

  it("skips degenerate triangles", () => {
    const positions = new Float32Array([
      0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 2, 0, 0, 5, 5, 5, 5, 5, 5, 6, 6, 6,
    ]);
    const bytes = serializeStl({ positions });
    expect(new DataView(bytes.buffer).getUint32(80, true)).toBe(1);
  });

  it("rejects malformed models", () => {
    expect(() => serializeStl({ positions: new Float32Array(4) })).toThrow(RangeError);
    expect(() => serializeStl({ positions: new Float32Array(9), indices: new Uint32Array([0, 1, 3]) })).toThrow(
      /out of range/,
    );
    expect(() => serializeStl({ positions: new Float32Array(9), colors: new Float32Array(4) })).toThrow(/colors/);
  });
});

describe("serialize3mf", () => {
  it("writes a valid OPC package with the 3MF core parts", () => {
    const parts = unpack(serialize3mf(indexedCube(), { objectName: "Cube & Co", title: "A <cube>" }));
    expect(Object.keys(parts)).toEqual(["[Content_Types].xml", "_rels/.rels", "3D/3dmodel.model"]);
    expect(parts["[Content_Types].xml"]).toContain(
      'Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"',
    );
    expect(parts["[Content_Types].xml"]).toContain(
      'Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"',
    );
    expect(parts["_rels/.rels"]).toContain('Target="/3D/3dmodel.model"');
    expect(parts["_rels/.rels"]).toContain('Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"');

    const xml = parts["3D/3dmodel.model"];
    const parsed = parseModelXml(xml);
    expect(parsed.model.unit).toBe("millimeter");
    expect(xml).toContain('xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"');
    expect(xml).toContain('<metadata name="Title">A &lt;cube&gt;</metadata>');
    expect(parsed.object).toMatchObject({ id: "2", type: "model", name: "Cube &amp; Co" });
    expect(xml).toContain('<item objectid="2"/>');
    expect(parsed.vertices).toHaveLength(8);
    expect(parsed.triangles).toHaveLength(12);
    expect(parsed.bases).toHaveLength(0);
    expect(parsed.object.pid).toBeUndefined();
  });

  it("deduplicates vertices of non-indexed models and preserves the geometry", () => {
    const parsed = parseModelXml(unpack(serialize3mf(COLORED_CUBE))["3D/3dmodel.model"]);
    expect(parsed.vertices).toHaveLength(8);
    expect(parsed.triangles).toHaveLength(12);
    const rebuilt = parsed.triangles.map((t) => [t.v1, t.v2, t.v3].flatMap((v) => parsed.vertices[Number(v)]));
    expect(rebuilt.sort()).toEqual(trianglesOf(COLORED_CUBE).sort());

    const edges = new Map<string, number>();
    for (const t of parsed.triangles) {
      const v = [t.v1, t.v2, t.v3];
      for (let k = 0; k < 3; k++) {
        const key = [v[k], v[(k + 1) % 3]].sort().join("-");
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    expect([...edges.values()].every((count) => count === 2)).toBe(true);
  });

  it("turns vertex colors into one base material per triangle with the most frequent as default", () => {
    const parsed = parseModelXml(unpack(serialize3mf(COLORED_CUBE))["3D/3dmodel.model"]);
    expect(parsed.bases.map((b) => b.displaycolor)).toEqual(["#F9D72CFF", "#FF0000FF", "#0000FF80"]);
    expect(parsed.object).toMatchObject({ pid: "1", pindex: "0" });
    expect(parsed.triangles.map((t) => t.p1 ?? "-")).toEqual([
      "-",
      "-",
      "1",
      "1",
      "-",
      "-",
      "-",
      "-",
      "-",
      "-",
      "2",
      "2",
    ]);
  });

  it("chooses the majority color of a triangle, else its first vertex color", () => {
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const red = [1, 0, 0, 1],
      green = [0, 1, 0, 1],
      blue = [0, 0, 1, 1];
    const model: MeshModel = {
      positions,
      indices: new Uint32Array([0, 2, 1, 0, 1, 3, 1, 2, 3, 0, 3, 2]),
      colors: new Float32Array([...red, ...green, ...green, ...blue]),
    };
    const parsed = parseModelXml(unpack(serialize3mf(model))["3D/3dmodel.model"]);
    const colorOf = (t: Record<string, string>) => parsed.bases[Number(t.p1 ?? parsed.object.pindex)].displaycolor;
    expect(parsed.triangles.map(colorOf)).toEqual(["#00FF00FF", "#FF0000FF", "#00FF00FF", "#FF0000FF"]);
  });

  it("skips triangles with repeated vertices and rejects empty meshes", () => {
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0]);
    expect(parseModelXml(unpack(serialize3mf({ positions }))["3D/3dmodel.model"]).triangles).toHaveLength(1);
    expect(() => serialize3mf({ positions: positions.slice(9) })).toThrow(RangeError);
  });

  it("writes metadata and rejects unknown metadata names", () => {
    const xml = unpack(serialize3mf(indexedCube(), { metadata: { Designer: "Me", Application: "scad" } }))[
      "3D/3dmodel.model"
    ];
    expect(xml).toContain('<metadata name="Designer">Me</metadata>');
    expect(xml).toContain('<metadata name="Application">scad</metadata>');
    expect(() => serialize3mf(indexedCube(), { metadata: { Foo: "x" } as never })).toThrow(/Unknown 3MF metadata/);
  });

  it("produces identical bytes for identical input", () => {
    expect(serialize3mf(COLORED_CUBE)).toEqual(serialize3mf(COLORED_CUBE));
  });

  it("computes standard CRC-32 checksums", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
});
