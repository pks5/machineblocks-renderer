import type { MeshModel, Serialize3mfOptions, ThreeMfMetadataName } from "./model.js";
import { formatFloat32, meshCorners } from "./meshCorners.js";
import { zipStored } from "./zip.js";

const METADATA_NAMES: readonly ThreeMfMetadataName[] = [
  "Title",
  "Designer",
  "Description",
  "Copyright",
  "LicenseTerms",
  "Rating",
  "CreationDate",
  "ModificationDate",
  "Application",
];

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>
`;

const RELATIONSHIPS = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>
`;

/**
 * Writes a mesh as a 3MF package in millimetres. Vertices are deduplicated by position;
 * per-vertex colors become one `basematerials` color per triangle.
 */
export function serialize3mf(model: MeshModel, options: Serialize3mfOptions = {}): Uint8Array {
  const { positions, colors } = model;
  const corners = meshCorners(model);

  const vertexIds = new Int32Array(positions.length / 3).fill(-1);
  const idsByPosition = new Map<string, number>();
  const vertices: string[] = [];
  const vertexId = (vertex: number) => {
    if (vertexIds[vertex]! >= 0) return vertexIds[vertex]!;
    const o = vertex * 3;
    const x = formatFloat32(positions[o]!),
      y = formatFloat32(positions[o + 1]!),
      z = formatFloat32(positions[o + 2]!);
    const key = `${x} ${y} ${z}`;
    let id = idsByPosition.get(key);
    if (id === undefined) {
      id = vertices.length;
      idsByPosition.set(key, id);
      vertices.push(`<vertex x="${x}" y="${y}" z="${z}"/>`);
    }
    vertexIds[vertex] = id;
    return id;
  };

  const triangles: number[] = [];
  const triangleColors: string[] = [];
  for (let c = 0; c < corners.length; c += 3) {
    const v1 = vertexId(corners[c]!),
      v2 = vertexId(corners[c + 1]!),
      v3 = vertexId(corners[c + 2]!);
    if (v1 === v2 || v2 === v3 || v1 === v3) continue;
    triangles.push(v1, v2, v3);
    if (colors) triangleColors.push(triangleColor(colors, corners[c]!, corners[c + 1]!, corners[c + 2]!));
  }
  if (triangles.length === 0) throw new RangeError("The model has no valid triangle; a 3MF object must not be empty.");

  const materials = colors ? collectMaterials(triangleColors) : null;
  const xml: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">',
  ];
  for (const [name, value] of metadataEntries(options))
    xml.push(` <metadata name="${name}">${escapeXml(value)}</metadata>`);
  xml.push(" <resources>");
  let objectAttributes = "";
  if (materials) {
    xml.push('  <basematerials id="1">');
    for (const color of materials.colors) xml.push(`   <base name="${color}" displaycolor="${color}"/>`);
    xml.push("  </basematerials>");
    objectAttributes = ` pid="1" pindex="${materials.defaultIndex}"`;
  }
  const name = options.objectName === undefined ? "" : ` name="${escapeXml(options.objectName)}"`;
  xml.push(`  <object id="2" type="model"${name}${objectAttributes}>`, "   <mesh>", "    <vertices>");
  for (const vertex of vertices) xml.push(`     ${vertex}`);
  xml.push("    </vertices>", "    <triangles>");
  for (let t = 0; t < triangles.length / 3; t++) {
    const index = materials?.indexOf.get(triangleColors[t]!);
    const property = materials && index !== materials.defaultIndex ? ` p1="${index}"` : "";
    xml.push(
      `     <triangle v1="${triangles[t * 3]!}" v2="${triangles[t * 3 + 1]!}" v3="${triangles[t * 3 + 2]!}"${property}/>`,
    );
  }
  xml.push(
    "    </triangles>",
    "   </mesh>",
    "  </object>",
    " </resources>",
    " <build>",
    '  <item objectid="2"/>',
    " </build>",
    "</model>",
    "",
  );

  const encoder = new TextEncoder();
  return zipStored([
    { name: "[Content_Types].xml", data: encoder.encode(CONTENT_TYPES) },
    { name: "_rels/.rels", data: encoder.encode(RELATIONSHIPS) },
    { name: "3D/3dmodel.model", data: encoder.encode(xml.join("\n")) },
  ]);
}

/**
 * The color shared by at least two corners, else the first corner's color, as `#RRGGBBAA`
 * (8-bit sRGB with alpha). Colors are never mixed.
 */
function triangleColor(colors: Float32Array, a: number, b: number, c: number): string {
  const ca = hexColor(colors, a),
    cb = hexColor(colors, b);
  if (ca === cb) return ca;
  const cc = hexColor(colors, c);
  return cb === cc ? cb : ca;
}

function hexColor(colors: Float32Array, vertex: number): string {
  let hex = "#";
  for (let i = 0; i < 4; i++) {
    const value = Math.round(Math.min(Math.max(colors[vertex * 4 + i]!, 0), 1) * 255);
    hex += (Number.isNaN(value) ? 0 : value).toString(16).padStart(2, "0").toUpperCase();
  }
  return hex;
}

/** Distinct colors in order of first use; the most frequent one (first on ties) is the default. */
function collectMaterials(triangleColors: string[]) {
  const counts = new Map<string, number>();
  for (const color of triangleColors) counts.set(color, (counts.get(color) ?? 0) + 1);
  const colors = [...counts.keys()];
  let defaultIndex = 0;
  colors.forEach((color, i) => {
    if (counts.get(color)! > counts.get(colors[defaultIndex]!)!) defaultIndex = i;
  });
  return { colors, defaultIndex, indexOf: new Map(colors.map((color, i) => [color, i])) };
}

function metadataEntries(options: Serialize3mfOptions): [ThreeMfMetadataName, string][] {
  const metadata: Partial<Record<string, string>> = { ...options.metadata };
  if (options.title !== undefined) metadata.Title = options.title;
  return Object.entries(metadata)
    .filter((entry): entry is [string, string] => entry[1]! !== undefined)
    .map(([name, value]) => {
      if (!METADATA_NAMES.includes(name as ThreeMfMetadataName)) {
        throw new RangeError(`Unknown 3MF metadata name "${name}". Allowed: ${METADATA_NAMES.join(", ")}.`);
      }
      return [name as ThreeMfMetadataName, value];
    });
}

function escapeXml(text: string): string {
  return text
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
