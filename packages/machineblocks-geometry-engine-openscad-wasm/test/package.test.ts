import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse } from "@blockml/parser";
import { readGeometryEngineManifest } from "@machineblocks/geometry-engine";
import { describe, expect, it } from "vitest";
import {
  ENGINE_ID,
  FALLBACK_FONT_FAMILY,
  FONTS_CONFIG,
  FONTS_DIRECTORY,
  RUNTIME_SCRIPT,
  RUNTIME_WASM,
  SHIPPED_FONT_FILES,
  VIRTUAL_FONTS_DIRECTORY,
} from "../src/engine.js";
import { LEGACY_LIBRARY_PACKAGE, LIBRARY_ASSET_DIRECTORY, LIBRARY_PACKAGE } from "../src/host/libraryAssets.js";

const ROOT = resolve(__dirname, "..");
const MODEL_DIR = join(ROOT, "blocks/com/machineblocks/bml/geometry/openscad");

interface Member {
  name: string;
  value?: { kind: string; value?: unknown };
}

function properties(file: string): (name: string) => string {
  const path = join(MODEL_DIR, file);
  const block = (parse(readFileSync(path, "utf8"), { filePath: path }).document as { block: { members: Member[] } }).block;
  const members = new Map(block.members.map((member) => [member.name, member]));
  return (name) => {
    const literal = members.get(name)?.value;
    expect(literal?.kind, name).toBe("literal");
    return String(literal!.value);
  };
}

function sha256(file: string): string {
  return createHash("sha256").update(readFileSync(join(ROOT, file))).digest("hex");
}

const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));

describe("OpenScadWasmEngine.bml", () => {
  const engine = properties("OpenScadWasmEngine.bml");

  it("matches the package manifest and the registered id", () => {
    expect(readGeometryEngineManifest(pkg)).toEqual({
      id: engine("engineId"),
      displayName: engine("displayName"),
      apiVersion: 1,
      compileTarget: engine("compileTarget"),
      host: engine("hostPath"),
      webview: engine("webviewPath"),
    });
    expect(ENGINE_ID).toBe(engine("engineId"));
  });

  it("names files the build produces and the package ships", () => {
    const build = readFileSync(join(ROOT, "scripts/build.mjs"), "utf8");
    expect(build).toContain(`outfile: "${engine("hostPath").slice(2)}"`);
    expect(build).toContain(`outfile: "${engine("webviewPath").slice(2)}"`);
    expect(pkg.files).toEqual(expect.arrayContaining(["dist", "runtime", "fonts", "blocks"]));
  });
});

describe("Fonts.bml", () => {
  const fonts = properties("Fonts.bml");

  it("matches the shipped font paths, fallback family, and package files", () => {
    expect(fonts("fontsDirectory")).toBe(`./${FONTS_DIRECTORY}`);
    expect(fonts("fontsConfigPath")).toBe(`./${FONTS_CONFIG}`);
    expect(fonts("virtualDirectory")).toBe(VIRTUAL_FONTS_DIRECTORY);
    expect(fonts("fallbackFamily")).toBe(FALLBACK_FONT_FAMILY);
    expect(existsSync(join(ROOT, fonts("fontsConfigPath")))).toBe(true);
    expect(existsSync(join(ROOT, fonts("licenseFile")))).toBe(true);
    expect(readFileSync(join(ROOT, fonts("licenseFile")), "utf8")).toContain("SIL OPEN FONT LICENSE Version 1.1");
    expect(readFileSync(join(ROOT, FONTS_CONFIG), "utf8")).toContain("<dir>/fonts</dir>");
    for (const file of SHIPPED_FONT_FILES) {
      expect(existsSync(join(ROOT, file)), file).toBe(true);
    }
    expect(pkg.files).toContain("fonts");
  });
});

describe("LibraryAssets.bml", () => {
  it("matches the code", () => {
    const assets = properties("LibraryAssets.bml");
    expect(assets("packageName")).toBe(LIBRARY_PACKAGE);
    expect(assets("legacyPackageName")).toBe(LEGACY_LIBRARY_PACKAGE);
    expect(assets("assetDirectory")).toBe(LIBRARY_ASSET_DIRECTORY);
  });
});

describe("OpenScadRuntime.bml", () => {
  const runtime = properties("OpenScadRuntime.bml");

  it("describes the shipped, unmodified runtime files the view loads", () => {
    expect(runtime("scriptPath")).toBe(`./${RUNTIME_SCRIPT}`);
    expect(runtime("wasmPath")).toBe(`./${RUNTIME_WASM}`);
    expect(sha256(runtime("scriptPath"))).toBe(runtime("scriptSha256"));
    expect(sha256(runtime("wasmPath"))).toBe(runtime("wasmSha256"));
  });

  it("ships the license texts, notices, and source offer", () => {
    for (const file of ["COPYING", "GPL-3.0.txt", "NOTICE.md", "SOURCE.md"]) {
      expect(existsSync(join(ROOT, runtime("licenseDirectory"), file)), file).toBe(true);
    }
    const source = readFileSync(join(ROOT, runtime("licenseDirectory"), "SOURCE.md"), "utf8");
    expect(source).toContain(runtime("sourceRevision"));
    expect(source).toContain(runtime("archiveUrl"));
    expect(source).toContain(runtime("archiveSha256"));
  });
});
