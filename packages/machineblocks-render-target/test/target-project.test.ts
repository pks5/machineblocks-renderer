import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parse } from "@blockml/parser";
import { TypeRegistry } from "@blockml/framework";
import { buildRenderSession, createRenderContext } from "@blockml/compiler";
import type { BomDocument } from "@blockml/bom";
import { BlockRenderEngine } from "@blockml/block-render-engine";
import createTarget, {
  MachineBlocksRenderTarget,
  checkOutputPath,
  moduleNameForManifestation,
  scadOutputPath,
  jsonOutputPath,
} from "@machineblocks/render-target";
import { SHOP_FQN, SHOP_PATH, SHOP_SOURCE, shopDocument } from "./shop-fixture.js";

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function temp(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "mb-target-")));
  temps.push(dir);
  return dir;
}

function write(path: string, content: string): void {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, content);
}

function document(source: string, filePath: string): BomDocument {
  const parsed = parse(source, { filePath });
  if (!parsed.document) {
    throw new Error(parsed.diagnostics.map((diagnostic) => diagnostic.message).join("\n"));
  }
  return parsed.document;
}

function render(
  host: BomDocument,
  options: Record<string, unknown>,
  session: { outputBasePath: string; rootDir?: string },
  extras: BomDocument[] = [],
) {
  const registry = new TypeRegistry();
  for (const extra of extras) {
    registry.register(extra);
  }
  registry.register(host);
  const built = buildRenderSession({
    typeRegistry: registry,
    targetName: "machineblocks-v3-scad",
    scopeKind: "document",
    sourceFilePath: host.source.filePath,
    ...session,
  });
  const target = new MachineBlocksRenderTarget(new BlockRenderEngine());
  return target.render({ scope: { kind: "document" }, targetOptions: options }, createRenderContext(built));
}

const LEAF = (pkg: string, name: string) => `<?xml version="1.0"?>
<p:${name} xmlns="http://blockml.org/bml"
  xmlns:p="${pkg}"
  xmlns:mbcore="com.machineblocks.bml.core">
  <baseType>mbcore:Block</baseType>
  <is>A plate</is>
  <aggregations>
    <_parts override="true">
      <composition>
        <mbcore:NativeBlock />
      </composition>
    </_parts>
  </aggregations>
</p:${name}>`;

const SET = `<?xml version="1.0"?>
<sets:Kit xmlns="http://blockml.org/bml"
  xmlns:bml="org.blockml.bml.annotation.BmlAnnotation"
  xmlns:sets="com.acme.bml.sets"
  xmlns:mbcore="com.machineblocks.bml.core"
  xmlns:dep="com.dep.bml.bricks">
  <baseType>mbcore:Set</baseType>
  <is>A set</is>
  <aggregations>
    <_parts override="true">
      <composition>
        <dep:Brick bml:id="00001" size="{x:2,y:2,z:3}" />
      </composition>
    </_parts>
  </aggregations>
</sets:Kit>`;

describe("identity naming", () => {
  it("keeps the definition FQN for path and module name", () => {
    expect(scadOutputPath("com.acme.bml.bricks.Brick")).toBe("com/acme/bml/bricks/Brick.scad");
    expect(jsonOutputPath("com.acme.bml.bricks.Brick")).toBe("com/acme/bml/bricks/Brick.json");
    expect(moduleNameForManifestation("com.acme.bml.bricks.Brick")).toBe("mb__com__acme__bml__bricks__Brick");
    expect(scadOutputPath("com.bml.acme.bml.Brick")).toBe("com/bml/acme/bml/Brick.scad");
  });
});

describe("blockml.target registration", () => {
  it("exports a factory whose instance carries the target name", () => {
    const target = createTarget();
    expect(target).toBeInstanceOf(MachineBlocksRenderTarget);
    expect(target.name).toBe("machineblocks-v3-scad");
  });
});

describe("project resolution in the target", () => {
  it("picks the first project ConfigSet from the host package source folder", () => {
    const root = temp();
    write(join(root, "package.json"), JSON.stringify({ name: "app", blockml: {} }));
    const shop = document(SHOP_SOURCE, join(root, "blocks/com/example/bml/config/Shop.bml"));
    const host = document(LEAF("com.example.bml.bricks", "Plate"), join(root, "blocks/com/example/bml/bricks/Plate.bml"));
    const result = render(host, { mbLibPath: "/mb" }, { outputBasePath: join(root, "scad"), rootDir: root }, [shop]);
    expect(result.diagnostics ?? []).toEqual([]);
    const content = result.files[0]?.content ?? "";
    expect(content).toContain("mb__com__example__bml__config__Shop__func__config(configProfile);");
    expect(content).toContain("use <../config/Shop.scad>;");
  });

  it("lets an explicit configSet win and rejects an unknown one", () => {
    const host = document(LEAF("com.example.bml.bricks", "Plate"), "/project/blocks/com/example/bml/bricks/Plate.bml");
    const ok = render(host, { mbLibPath: "/mb", configSet: SHOP_FQN }, { outputBasePath: "/project/scad" }, [shopDocument()]);
    expect(ok.diagnostics ?? []).toEqual([]);
    const bad = render(host, { mbLibPath: "/mb", configSet: "com.example.bml.Nope" }, { outputBasePath: "/project/scad" }, [
      shopDocument(),
    ]);
    expect(bad.files).toEqual([]);
    expect(bad.diagnostics?.map((diagnostic) => diagnostic.code)).toEqual(["MB_CONFIG_SET_UNKNOWN"]);
  });

  it("defaults mbLibPath to the installed core and resolves a relative one against rootDir", () => {
    const shop = document(SHOP_SOURCE, SHOP_PATH);
    const defaulted = render(shop, {}, { outputBasePath: "/project/scad" });
    expect(defaulted.diagnostics ?? []).toEqual([]);

    const host = document(LEAF("com.example.bml.bricks", "Plate"), "/project/blocks/com/example/bml/bricks/Plate.bml");
    const relative = render(host, { mbLibPath: "lib/mb", configSet: SHOP_FQN }, { outputBasePath: "/project/scad", rootDir: "/project" }, [
      shopDocument(),
    ]);
    expect(relative.files[0]?.content).toContain("use <../../../../../lib/mb/lib/block.scad>;");
  });

  it("uses the project root as mbLibPath when the project is @machineblocks/core", () => {
    const root = temp();
    write(join(root, "package.json"), JSON.stringify({ name: "@machineblocks/core", blockml: {} }));
    write(join(root, "lib/block.scad"), "");
    const host = document(LEAF("com.example.bml.bricks", "Plate"), join(root, "blocks/com/example/bml/bricks/Plate.bml"));
    const shop = document(SHOP_SOURCE, join(root, "blocks/com/example/bml/config/Shop.bml"));
    const result = render(host, {}, { outputBasePath: join(root, "scad"), rootDir: root }, [shop]);
    expect(result.files[0]?.content).toContain("use <../../../../../lib/block.scad>;");
  });

  it("points a reference into another package at that package's output directory", () => {
    const root = temp();
    write(join(root, "package.json"), JSON.stringify({ name: "app", blockml: {} }));
    const dep = join(root, "node_modules/dep");
    write(
      join(dep, "package.json"),
      JSON.stringify({ name: "dep", blockml: { targets: { "machineblocks-v3-scad": { outputDir: "gen" } } } }),
    );
    const shop = document(SHOP_SOURCE, join(root, "blocks/com/example/bml/config/Shop.bml"));
    const brick = document(LEAF("com.dep.bml.bricks", "Brick"), join(dep, "blocks/com/dep/bml/bricks/Brick.bml"));
    const host = document(SET, join(root, "blocks/com/acme/bml/sets/Kit.bml"));
    const result = render(host, { mbLibPath: "/mb" }, { outputBasePath: join(root, "scad"), rootDir: root }, [shop, brick]);
    expect(result.diagnostics ?? []).toEqual([]);
    const content = result.files[0]?.content ?? "";
    expect(content).toContain("use <../../../../../node_modules/dep/gen/com/dep/bml/bricks/Brick.scad>;");
    expect(content).toContain("use <../../../example/bml/config/Shop.scad>;");
    expect(content).toContain("mb__com__dep__bml__bricks__Brick(");
  });

  it("defaults another package's output directory to scad", () => {
    const root = temp();
    write(join(root, "package.json"), JSON.stringify({ name: "app", blockml: {} }));
    const dep = join(root, "node_modules/dep");
    write(join(dep, "package.json"), JSON.stringify({ name: "dep", blockml: {} }));
    const shop = document(SHOP_SOURCE, join(dep, "blocks/com/example/bml/config/Shop.bml"));
    const host = document(LEAF("com.acme.bml.bricks", "Plate"), join(root, "blocks/com/acme/bml/bricks/Plate.bml"));
    const result = render(host, { mbLibPath: "/mb", configSet: SHOP_FQN }, { outputBasePath: join(root, "scad"), rootDir: root }, [shop]);
    expect(result.files[0]?.content).toContain("use <../../../../../node_modules/dep/scad/com/example/bml/config/Shop.scad>;");
  });
});

describe("output checks", () => {
  it("rejects paths that leave the output directory", () => {
    for (const path of ["", "../x.scad", "/abs/x.scad", "a/../../x.scad"]) {
      const checked = checkOutputPath("/project/scad", path);
      expect(checked.ok).toBe(false);
      if (!checked.ok) {
        expect(checked.code).toBe("MB_OUTPUT_ESCAPES_OUT");
      }
    }
    expect(checkOutputPath("/project/scad", "com/acme/bml/Brick.scad")).toEqual({ ok: true });
  });

  it("rejects a symlinked directory that leaves the output directory", () => {
    const root = temp();
    mkdirSync(join(root, "scad"));
    mkdirSync(join(root, "elsewhere"));
    symlinkSync(join(root, "elsewhere"), join(root, "scad/com"));
    const checked = checkOutputPath(join(root, "scad"), "com/Brick.scad");
    expect(checked.ok).toBe(false);
    if (!checked.ok) {
      expect(checked.code).toBe("MB_OUTPUT_ESCAPES_OUT");
    }
  });

  it("guards a .bml file when the output directory is the source folder", () => {
    const root = temp();
    write(join(root, "blocks/com/Brick.scad"), "");
    symlinkSync(join(root, "blocks/com/Brick.bml"), join(root, "blocks/com/Link.scad"));
    write(join(root, "blocks/com/Brick.bml"), "<x/>");
    const checked = checkOutputPath(join(root, "blocks"), "com/Link.scad");
    expect(checked.ok).toBe(false);
    if (!checked.ok) {
      expect(checked.code).toBe("MB_OUTPUT_OVERWRITES_BML");
    }
  });

  it("reports an escaping path from render as a diagnostic", () => {
    const root = temp();
    mkdirSync(join(root, "scad"));
    mkdirSync(join(root, "elsewhere"));
    symlinkSync(join(root, "elsewhere"), join(root, "scad/com"));
    const result = render(document(SHOP_SOURCE, SHOP_PATH), { mbLibPath: "/mb" }, { outputBasePath: join(root, "scad") });
    expect(result.files).toEqual([]);
    expect(result.diagnostics?.map((diagnostic) => diagnostic.code)).toEqual(["MB_OUTPUT_ESCAPES_OUT"]);
  });
});
