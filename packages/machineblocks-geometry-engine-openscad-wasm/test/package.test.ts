import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse } from "@blockml/parser";
import { readGeometryEngineManifest } from "@machineblocks/geometry-engine";
import { describe, expect, it } from "vitest";
import { ENGINE_ID, RUNTIME_SCRIPT, RUNTIME_WASM } from "../src/engine.js";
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
    expect(pkg.files).toEqual(expect.arrayContaining(["dist", "runtime", "blocks"]));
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
