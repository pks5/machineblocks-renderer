import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { CollectedScad } from "@machineblocks/scad-renderer";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CompiledFile, CompiledOutput, EngineHostContext } from "@machineblocks/geometry-engine";
import type { OpenScadPayload } from "../src/engine.js";
import { fontFileMatches, readFontFaces } from "../src/host/fontNames.js";
import { createOpenScadHost } from "../src/host/index.js";
import { fontNamesInScad, requestedFontNames } from "../src/host/requestedFonts.js";
import { defaultFontDirectories, findSystemFonts } from "../src/host/systemFonts.js";

const PACKAGE = resolve(__dirname, "..");
const ROOT = "/ws/project";
const BRICK_SCAD = `${ROOT}/scad/com/acme/examples/Brick.scad`;

function collected(source: string, files: CollectedScad["files"] = []): CollectedScad {
  return {
    mainPath: "/project/Brick.scad",
    source,
    files,
    realPaths: { "/project/Brick.scad": BRICK_SCAD },
    missing: [],
    unresolved: [],
  };
}

function file(absolutePath: string): CompiledFile {
  return { path: absolutePath.slice(ROOT.length + 1), absolutePath, rootFile: false };
}

function output(files: CompiledFile[]): CompiledOutput {
  return { target: "machineblocks-v3-scad", rootDir: ROOT, outDir: `${ROOT}/scad`, files };
}

function context(contents: Record<string, string>): EngineHostContext {
  const files = new Map(Object.entries(contents));
  return {
    readFile: async (path) => files.get(path),
    compileDefinition: async () => output([]),
  };
}

describe("font name tables", () => {
  it("reads Liberation Sans family, full name, and style", async () => {
    const regular = new Uint8Array(await readFile(join(PACKAGE, "fonts/LiberationSans-Regular.ttf")));
    const bold = new Uint8Array(await readFile(join(PACKAGE, "fonts/LiberationSans-Bold.ttf")));
    expect(readFontFaces(regular)[0]).toMatchObject({
      family: expect.arrayContaining(["Liberation Sans"]),
      fullName: expect.arrayContaining(["Liberation Sans"]),
    });
    expect(fontFileMatches(readFontFaces(bold), "Liberation Sans Bold")).toBe(true);
    expect(fontFileMatches(readFontFaces(bold), "Liberation Sans:style=Bold")).toBe(true);
    expect(fontFileMatches(readFontFaces(regular), "RBNo3.1 Black")).toBe(false);
  });

  it("reads a face that lives in a TTC collection", async () => {
    const ttf = new Uint8Array(await readFile(join(PACKAGE, "fonts/LiberationSans-Regular.ttf")));
    const header = 16;
    const ttc = new Uint8Array(header + ttf.length);
    ttc.set([0x74, 0x74, 0x63, 0x66, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x10]);
    ttc.set(ttf, header);
    const view = new DataView(ttc.buffer);
    const tableCount = view.getUint16(header + 4);
    for (let i = 0; i < tableCount; i++) {
      const record = header + 12 + i * 16;
      view.setUint32(record + 8, view.getUint32(record + 8) + header);
    }
    expect(fontFileMatches(readFontFaces(ttc), "Liberation Sans")).toBe(true);
  });
});

describe("requested font names", () => {
  it("collects textFont, combined styles, text() fonts, and customizer lists", () => {
    const source = `
      textFont = "RBNo3.1 Black"; // [Creato Display, RBNo3.1 Black]
      textStyle = "Bold"; // [Bold, Italic]
      font = "Liberation Sans";
      text("A", font="Font Awesome 6 Free Solid");
    `;
    expect(fontNamesInScad(source)).toEqual(
      expect.arrayContaining([
        "RBNo3.1 Black",
        "Creato Display",
        "Liberation Sans",
        "Font Awesome 6 Free Solid",
        "RBNo3.1 Black:style=Bold",
        "RBNo3.1 Black:style=Italic",
      ]),
    );
  });

  it("collects preset parameter set fonts", () => {
    const names = requestedFontNames(
      collected("brick();"),
      JSON.stringify({
        parameterSets: {
          A: { textFont: "RBNo3.1 Black", textStyle: "Black" },
          B: { textFont: "Liberation Sans" },
        },
      }),
    );
    expect(names).toEqual(expect.arrayContaining(["RBNo3.1 Black", "RBNo3.1 Black:style=Black", "Liberation Sans"]));
  });
});

describe("system font lookup", () => {
  let dir: string;

  beforeEach(async () => {
    dir = (await mkdtemp(join(tmpdir(), "mb-fonts-"))).replace(/\\/g, "/");
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "FixtureBold.ttf"), await readFile(join(PACKAGE, "fonts/LiberationSans-Bold.ttf")));
    await writeFile(join(dir, "ignore.txt"), "nope");
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("returns only files that match requested names", async () => {
    const found = await findSystemFonts(["Liberation Sans Bold", "Missing Face"], [dir]);
    expect(found).toHaveLength(1);
    expect(found[0]!.path).toBe("/fonts/FixtureBold.ttf");
    expect(found[0]!.content).toBeInstanceOf(Uint8Array);
    expect(found[0]!.content.byteLength).toBeGreaterThan(1000);
  });

  it("omits missing fonts without throwing", async () => {
    await expect(findSystemFonts(["Not Installed"], [dir])).resolves.toEqual([]);
  });

  it("lists the documented platform directories", () => {
    expect(defaultFontDirectories("darwin", "/Users/me")).toEqual([
      "/System/Library/Fonts",
      "/Library/Fonts",
      "/Users/me/Library/Fonts",
    ]);
    expect(defaultFontDirectories("linux", "/home/me")).toEqual([
      "/usr/share/fonts",
      "/usr/local/share/fonts",
      "/home/me/.fonts",
      "/home/me/.local/share/fonts",
    ]);
    expect(defaultFontDirectories("win32", "C:\\Users\\me", { WINDIR: "C:\\Windows", LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local" })).toEqual([
      "C:\\Windows\\Fonts",
      "C:\\Users\\me\\AppData\\Local\\Microsoft\\Windows\\Fonts",
    ]);
  });
});

describe("prepare font collection", () => {
  let dir: string;

  beforeEach(async () => {
    dir = (await mkdtemp(join(tmpdir(), "mb-prepare-fonts-"))).replace(/\\/g, "/");
    await writeFile(join(dir, "FixtureBold.ttf"), await readFile(join(PACKAGE, "fonts/LiberationSans-Bold.ttf")));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("attaches a matching system font when the fixture directory finds it", async () => {
    const host = createOpenScadHost({ fontDirectories: [dir] });
    const prepared = await host.prepareModel(
      output([file(BRICK_SCAD)]),
      context({ [BRICK_SCAD]: 'textFont = "Liberation Sans Bold";\nbrick();\n' }),
    );
    const fonts = (prepared.payload as OpenScadPayload).fonts;
    expect(fonts).toHaveLength(1);
    expect(fonts![0]!.path).toBe("/fonts/FixtureBold.ttf");
    expect(fonts![0]!.content).toBeInstanceOf(Uint8Array);
  });

  it("succeeds and omits the system font when it is not installed", async () => {
    const host = createOpenScadHost({ fontDirectories: [dir] });
    const prepared = await host.prepareModel(
      output([file(BRICK_SCAD)]),
      context({ [BRICK_SCAD]: 'textFont = "RBNo3.1 Black";\nbrick();\n' }),
    );
    expect((prepared.payload as OpenScadPayload).fonts).toBeUndefined();
    expect(prepared.warnings).toEqual([]);
  });

  it("collects preset catalog fonts", async () => {
    const host = createOpenScadHost({ fontDirectories: [dir] });
    const json = `${ROOT}/scad/com/acme/examples/Brick.json`;
    const prepared = await host.preparePresets(
      output([file(BRICK_SCAD)]),
      output([file(json)]),
      context({
        [BRICK_SCAD]: "brick();\n",
        [json]: JSON.stringify({ parameterSets: { Bold: { textFont: "Liberation Sans Bold" } } }),
      }),
    );
    expect((prepared.payload as OpenScadPayload).fonts?.[0]?.path).toBe("/fonts/FixtureBold.ttf");
  });
});
