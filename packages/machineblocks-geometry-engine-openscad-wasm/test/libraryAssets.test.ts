import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { CollectedScad } from "@machineblocks/scad-renderer";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { withLibraryAssets } from "../src/host/libraryAssets.js";

let ws: string;
let core: string;

async function put(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}

async function read(path: string): Promise<Uint8Array | undefined> {
  try {
    const bytes = await readFile(path);
    return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  } catch {
    return undefined;
  }
}

function collected(main = "scad/x/Brick.scad"): CollectedScad {
  const mainPath = `/project/${main}`;
  return {
    mainPath,
    source: "brick();",
    files: [{ path: "/project/node_modules/@machineblocks/core/lib/block.scad", content: "module b() {}" }],
    realPaths: {
      [mainPath]: `${ws}/${main}`,
      "/project/node_modules/@machineblocks/core/lib/block.scad": `${core}/lib/block.scad`,
    },
    missing: [],
    unresolved: [],
  };
}

describe("withLibraryAssets", () => {
  beforeEach(async () => {
    ws = (await mkdtemp(join(tmpdir(), "mb-assets-"))).replace(/\\/g, "/");
    core = `${ws}/node_modules/@machineblocks/core`;
    await put(`${ws}/package.json`, JSON.stringify({ name: "project" }));
    await put(`${core}/package.json`, JSON.stringify({ name: "@machineblocks/core" }));
    await put(`${core}/lib/block.scad`, "module b() {}");
  });

  afterEach(async () => {
    await rm(ws, { recursive: true, force: true });
  });

  it("adds the pattern files of the core package beside its library files", async () => {
    await put(`${core}/pattern/bolt.svg`, "<svg/>");
    await put(`${core}/pattern/anchor.svg`, "<svg a/>");
    await put(`${core}/pattern/sub/nested.svg`, "<svg/>");
    const result = await withLibraryAssets(collected(), read);
    expect(result.files.map((file) => file.path)).toEqual([
      "/project/node_modules/@machineblocks/core/lib/block.scad",
      "/project/node_modules/@machineblocks/core/pattern/anchor.svg",
      "/project/node_modules/@machineblocks/core/pattern/bolt.svg",
    ]);
    expect(result.realPaths["/project/node_modules/@machineblocks/core/pattern/bolt.svg"]).toBe(`${core}/pattern/bolt.svg`);
    expect(new TextDecoder().decode(result.files[2]!.content as Uint8Array)).toBe("<svg/>");
  });

  it("drops the dynamic references of the library whose assets it supplied", async () => {
    await put(`${core}/pattern/bolt.svg`, "<svg/>");
    const base = collected();
    const at = (from: string, reason: "dynamic" | "malformed") => ({ from, line: 1, column: 1, reference: "f", reason });
    base.unresolved = [
      at(`${core}/lib/shape/svg3d.scad`, "dynamic"),
      at(`${core}/lib/shape/svg3d.scad`, "malformed"),
      at(`${ws}/scad/x/Brick.scad`, "dynamic"),
    ];
    const result = await withLibraryAssets(base, read);
    expect(result.unresolved.map((reference) => [reference.from, reference.reason])).toEqual([
      [`${core}/lib/shape/svg3d.scad`, "malformed"],
      [`${ws}/scad/x/Brick.scad`, "dynamic"],
    ]);
  });

  it("leaves the collection unchanged when nothing can be added", async () => {
    const plain = collected();
    expect(await withLibraryAssets(plain, read)).toBe(plain);

    await put(`${core}/pattern/bolt.svg`, "<svg/>");
    const outside = { ...collected(), mainPath: "/main.scad", realPaths: { "/main.scad": `${ws}/scad/x/Brick.scad` } };
    expect(await withLibraryAssets(outside, read)).toBe(outside);

    await put(`${core}/package.json`, "{ broken");
    const broken = collected();
    expect(await withLibraryAssets(broken, read)).toBe(broken);
    await put(`${core}/package.json`, JSON.stringify({ version: "1" }));
    expect(await withLibraryAssets(broken, read)).toBe(broken);
  });

  it("does not replace files that were collected already", async () => {
    await put(`${core}/pattern/bolt.svg`, "<svg/>");
    const base = collected();
    base.realPaths["/project/node_modules/@machineblocks/core/pattern/bolt.svg"] = `${core}/pattern/bolt.svg`;
    expect(await withLibraryAssets(base, read)).toBe(base);
  });
});
