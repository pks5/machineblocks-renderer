import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { FONTS_CONFIG, RUNTIME_SCRIPT, RUNTIME_WASM, SHIPPED_FONT_FILES } from "../src/engine.js";

const PACKAGE = resolve(__dirname, "..");

interface OpenScadInstance {
  FS: {
    mkdir(path: string): void;
    writeFile(path: string, data: string | Uint8Array): void;
    readFile(path: string, options: { encoding: "utf8" }): string;
  };
  callMain(args: string[]): number;
}

async function renderText(font: string): Promise<{ vertices: number; log: string[] }> {
  const { default: OpenSCAD } = (await import(pathToFileURL(resolve(PACKAGE, RUNTIME_SCRIPT)).href)) as {
    default: (options: Record<string, unknown>) => Promise<OpenScadInstance>;
  };
  const log: string[] = [];
  const instance = await OpenSCAD({
    noInitialRun: true,
    wasmBinary: readFileSync(resolve(PACKAGE, RUNTIME_WASM)),
    print: (text: string) => log.push(text),
    printErr: (text: string) => log.push(text),
    locateFile: (path: string) => path,
  });
  instance.FS.mkdir("/fonts");
  instance.FS.writeFile("/fonts/fonts.conf", readFileSync(resolve(PACKAGE, FONTS_CONFIG), "utf8"));
  for (const file of SHIPPED_FONT_FILES) {
    instance.FS.writeFile(`/fonts/${file.slice(file.lastIndexOf("/") + 1)}`, readFileSync(resolve(PACKAGE, file)));
  }
  instance.FS.mkdir("/out");
  instance.FS.writeFile("/input.scad", `linear_extrude(1) text("A", font=${JSON.stringify(font)});`);
  const exit = instance.callMain(["/input.scad", "-o", "/out/out.off", "--export-format=off", "--backend=manifold"]);
  expect(exit).toBe(0);
  const off = instance.FS.readFile("/out/out.off", { encoding: "utf8" });
  const vertices = Number(off.trim().split(/\s+/)[1]);
  return { vertices, log };
}

describe("WASM text() with shipped fonts", () => {
  it("renders a non-empty mesh with Liberation Sans", async () => {
    const { vertices } = await renderText("Liberation Sans");
    expect(vertices).toBeGreaterThan(0);
  });

  it("falls back to Liberation Sans when RBNo3.1 Black is missing", async () => {
    const liberation = await renderText("Liberation Sans");
    const missing = await renderText("RBNo3.1 Black");
    expect(missing.vertices).toBeGreaterThan(0);
    expect(missing.vertices).toBe(liberation.vertices);
  });
});
