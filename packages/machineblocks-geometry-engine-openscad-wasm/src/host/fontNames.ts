/** Names Fontconfig and OpenSCAD use for one face inside a font file. */
export interface FontFaceNames {
  family: string[];
  style: string[];
  fullName: string[];
  postscriptName: string[];
}

const NAME_FAMILY = 1;
const NAME_STYLE = 2;
const NAME_FULL = 4;
const NAME_POSTSCRIPT = 6;
const NAME_TYPO_FAMILY = 16;
const NAME_TYPO_STYLE = 17;

function u16(data: Uint8Array, offset: number): number {
  return (data[offset]! << 8) | data[offset + 1]!;
}

function u32(data: Uint8Array, offset: number): number {
  return ((data[offset]! << 24) | (data[offset + 1]! << 16) | (data[offset + 2]! << 8) | data[offset + 3]!) >>> 0;
}

function tag(data: Uint8Array, offset: number): string {
  return String.fromCharCode(data[offset]!, data[offset + 1]!, data[offset + 2]!, data[offset + 3]!);
}

function decodeName(data: Uint8Array, platform: number, encoding: number): string {
  if (platform === 0 || platform === 3 || (platform === 2 && encoding === 1)) {
    let text = "";
    for (let i = 0; i + 1 < data.length; i += 2) {
      text += String.fromCharCode((data[i]! << 8) | data[i + 1]!);
    }
    return text.replace(/\0/g, "").trim();
  }
  return new TextDecoder("latin1").decode(data).replace(/\0/g, "").trim();
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter((value) => value.length > 0))];
}

function readFaceNames(data: Uint8Array, fontOffset: number): FontFaceNames | undefined {
  if (fontOffset + 12 > data.length) {
    return undefined;
  }
  const tableCount = u16(data, fontOffset + 4);
  let nameOffset: number | undefined;
  let nameLength: number | undefined;
  for (let i = 0; i < tableCount; i++) {
    const record = fontOffset + 12 + i * 16;
    if (record + 16 > data.length) {
      return undefined;
    }
    if (tag(data, record) === "name") {
      nameOffset = u32(data, record + 8);
      nameLength = u32(data, record + 12);
      break;
    }
  }
  if (nameOffset === undefined || nameLength === undefined || nameOffset + 6 > data.length) {
    return undefined;
  }
  const count = u16(data, nameOffset + 2);
  const stringOffset = nameOffset + u16(data, nameOffset + 4);
  const family: string[] = [];
  const style: string[] = [];
  const fullName: string[] = [];
  const postscriptName: string[] = [];
  for (let i = 0; i < count; i++) {
    const record = nameOffset + 6 + i * 12;
    if (record + 12 > data.length) {
      break;
    }
    const platform = u16(data, record);
    const encoding = u16(data, record + 2);
    const nameId = u16(data, record + 6);
    const length = u16(data, record + 8);
    const offset = stringOffset + u16(data, record + 10);
    if (offset + length > data.length) {
      continue;
    }
    const value = decodeName(data.subarray(offset, offset + length), platform, encoding);
    if (!value) {
      continue;
    }
    if (nameId === NAME_FAMILY || nameId === NAME_TYPO_FAMILY) {
      family.push(value);
    } else if (nameId === NAME_STYLE || nameId === NAME_TYPO_STYLE) {
      style.push(value);
    } else if (nameId === NAME_FULL) {
      fullName.push(value);
    } else if (nameId === NAME_POSTSCRIPT) {
      postscriptName.push(value);
    }
  }
  return {
    family: unique(family),
    style: unique(style),
    fullName: unique(fullName),
    postscriptName: unique(postscriptName),
  };
}

/** Offsets of each face in a TTF, OTF or TTC buffer. */
export function fontFaceOffsets(data: Uint8Array): number[] {
  if (data.length >= 12 && tag(data, 0) === "ttcf") {
    const count = u32(data, 8);
    const offsets: number[] = [];
    for (let i = 0; i < count; i++) {
      const at = 12 + i * 4;
      if (at + 4 > data.length) {
        break;
      }
      offsets.push(u32(data, at));
    }
    return offsets;
  }
  return data.length >= 12 ? [0] : [];
}

/** Name-table faces of a TTF, OTF or TTC file. Unreadable files yield no faces. */
export function readFontFaces(data: Uint8Array): FontFaceNames[] {
  const faces: FontFaceNames[] = [];
  for (const offset of fontFaceOffsets(data)) {
    const face = readFaceNames(data, offset);
    if (face && (face.family.length > 0 || face.fullName.length > 0)) {
      faces.push(face);
    }
  }
  return faces;
}

function normalize(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/** All names OpenSCAD/Fontconfig may use for the faces of one file. */
export function fontMatchNames(faces: readonly FontFaceNames[]): string[] {
  const names: string[] = [];
  for (const face of faces) {
    names.push(...face.family, ...face.fullName, ...face.postscriptName);
    for (const family of face.family) {
      for (const style of face.style) {
        names.push(`${family} ${style}`, `${family}:style=${style}`);
      }
    }
  }
  return unique(names);
}

/** True when a requested OpenSCAD font name matches a face of the file. */
export function fontFileMatches(faces: readonly FontFaceNames[], requested: string): boolean {
  const want = normalize(requested);
  if (!want) {
    return false;
  }
  return fontMatchNames(faces).some((name) => normalize(name) === want);
}
