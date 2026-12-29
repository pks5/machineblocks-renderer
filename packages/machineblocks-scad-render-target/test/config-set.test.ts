import { describe, expect, it } from "vitest";
import { parse } from "@blockml/parser";
import { TypeRegistry } from "@blockml/framework";
import { buildRenderSession, createRenderContext } from "@blockml/compiler";
import type { BomDocument } from "@blockml/bom";
import { BlockRenderEngine } from "@blockml/block-render-engine";
import { MachineBlocksScadRenderTarget, resolveConfigSet } from "@machineblocks/scad-render-target";
import { SHOP_OPTIONS, SHOP_PATH, SHOP_SOURCE, shopDocument, OUT, at } from "./shop-fixture.js";

function document(source: string, filePath: string): BomDocument {
  const parsed = parse(source, { filePath: at(filePath) });
  if (!parsed.document) {
    throw new Error(parsed.diagnostics.map((diagnostic) => diagnostic.message).join("\n"));
  }
  return parsed.document;
}

function render(source: string, filePath: string, extras: BomDocument[] = [], targetOptions: unknown = SHOP_OPTIONS) {
  const registry = new TypeRegistry();
  registry.register(shopDocument());
  for (const extra of extras) {
    registry.register(extra);
  }
  registry.register(document(source, filePath));
  const session = buildRenderSession({
    typeRegistry: registry,
    targetName: "machineblocks-v3-scad",
    scopeKind: "document",
    sourceFilePath: at(filePath),
    outputBasePath: OUT,
  });
  const target = new MachineBlocksScadRenderTarget(new BlockRenderEngine());
  return target.render({ scope: { kind: "document" }, targetOptions }, createRenderContext(session));
}

function configSet(name: string, packageFqn: string, profiles: string): string {
  return `<?xml version="1.0"?>
<config:${name} xmlns="http://blockml.org/bml"
  xmlns:bml="org.blockml.bml.annotation.BmlAnnotation"
  xmlns:config="${packageFqn}"
  xmlns:mbcore="com.machineblocks.bml.core">
  <baseType>mbcore:ConfigSet</baseType>
  <is>A config set</is>
  <aggregations>
    <profiles override="true">
      <composition>
        ${profiles}
      </composition>
    </profiles>
  </aggregations>
</config:${name}>`;
}

const LEAF = `<?xml version="1.0"?>
<bricks:Plate xmlns="http://blockml.org/bml"
  xmlns:bricks="com.machineblocks.bml.bricks"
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
</bricks:Plate>`;

describe("ConfigSet", () => {
  it("emits one function per profile and falls back to the first", () => {
    const result = render(SHOP_SOURCE, SHOP_PATH, [], { mbLibPath: "/mb" });
    expect(result.diagnostics ?? []).toEqual([]);
    const content = result.files[0]?.content ?? "";
    expect(content).toContain("function mb__com__example__bml__config__Shop__func__config(profile) =");
    expect(content).toContain('profile == "draft" ? mb__com__example__bml__config__Shop__func__draft()');
    expect(content).toContain('profile == "final" ? mb__com__example__bml__config__Shop__func__final()');
    expect(content).toContain(": mb__com__example__bml__config__Shop__func__draft();");
    expect(content).toContain('function mb__com__example__bml__config__Shop__func__draft() = [\n    ["printerLayerHeight", 0.1]\n];');
    expect(content).not.toContain("configProfile");
    expect(content).not.toContain("use <");
  });

  it("builds the customizer dropdown from the selected set", () => {
    const mill = "com.example.bml.config.Mill";
    const result = render(LEAF, "plate.bml", [document(configSet("Mill", "com.example.bml.config", '<mbcore:ConfigProfile bml:id="coarse" name="Coarse" printerLayerHeight="0.3" />'), "/project/blocks/com/example/bml/config/Mill.bml")], { mbLibPath: "/mb", configSet: mill });
    expect(result.diagnostics ?? []).toEqual([]);
    const content = result.files[0]?.content ?? "";
    expect(content).toContain('configProfile = "coarse"; // [coarse:Coarse]');
    expect(content).toContain("mb__com__example__bml__config__Mill__func__config(configProfile);");
    expect(content).toContain("use <../../../example/bml/config/Mill.scad>;");
    expect(content).not.toContain("draft:Draft");
  });

  it("reports a profile without a name", () => {
    const result = render(
      configSet("Bare", "com.example.bml.config", '<mbcore:ConfigProfile bml:id="only" printerLayerHeight="0.1" />'),
      "/project/blocks/com/example/bml/config/Bare.bml",
      [],
      { mbLibPath: "/mb" },
    );
    expect(result.files).toEqual([]);
    expect(result.diagnostics?.map((diagnostic) => diagnostic.code)).toEqual(["MB_CONFIG_PROFILE_INCOMPLETE"]);
  });

  it("uses the first project set, then the first core set", () => {
    const registry = new TypeRegistry();
    registry.register(document(abstractConfigSet(), "/core/blocks/com/machineblocks/bml/core/ConfigSet.bml"));
    registry.register(
      document(
        configSet("Aaa", "com.machineblocks.bml.config", '<mbcore:ConfigProfile bml:id="aaa" name="Aaa" />'),
        "/core/blocks/com/machineblocks/bml/config/Aaa.bml",
      ),
    );
    registry.register(
      document(
        configSet("DefaultConfigSet", "com.machineblocks.bml.config", '<mbcore:ConfigProfile bml:id="fine" name="Fine" />'),
        "/core/blocks/com/machineblocks/bml/config/DefaultConfigSet.bml",
      ),
    );
    expect(resolveConfigSet(registry, "/repo/blocks")).toEqual({
      ok: true,
      fqn: "com.machineblocks.bml.config.Aaa",
    });

    registry.register(
      document(
        configSet("Later", "com.example.bml.config", '<mbcore:ConfigProfile bml:id="beta" name="Beta" />'),
        "/repo/blocks/z/Later.bml",
      ),
    );
    registry.register(
      document(
        configSet("First", "com.example.bml.config", '<mbcore:ConfigProfile bml:id="alpha" name="Alpha" />'),
        "/repo/blocks/a/First.bml",
      ),
    );
    expect(resolveConfigSet(registry, "/repo/blocks")).toEqual({
      ok: true,
      fqn: "com.example.bml.config.First",
    });
  });

  it("emits an empty function for a profile with no extra properties", () => {
    const result = render(
      configSet("Bare", "com.example.bml.config", '<mbcore:ConfigProfile bml:id="only" name="Only" />'),
      "/project/blocks/com/example/bml/config/Bare.bml",
      [],
      { mbLibPath: "/mb" },
    );
    expect(result.diagnostics ?? []).toEqual([]);
    expect(result.files[0]?.content ?? "").toContain("function mb__com__example__bml__config__Bare__func__only() = [];");
  });

  it("omits a property that has no value after complete resolve", () => {
    const result = render(
      configSet("Bare", "com.example.bml.config", '<mbcore:ConfigProfile bml:id="only" name="Only" />'),
      "/project/blocks/com/example/bml/config/Bare.bml",
      [document(configProfileType(), "/project/blocks/com/machineblocks/bml/core/ConfigProfile.bml")],
      { mbLibPath: "/mb" },
    );
    expect(result.diagnostics ?? []).toEqual([]);
    expect(result.files[0]?.content ?? "").toContain("function mb__com__example__bml__config__Bare__func__only() = [];");
    expect(result.files[0]?.content ?? "").not.toContain("printerLayerHeight");
  });

  it("emits a property that has a value only after complete resolve", () => {
    const result = render(
      configSet("Bare", "com.example.bml.config", '<mbcore:ConfigProfile bml:id="only" name="Only" />'),
      "/project/blocks/com/example/bml/config/Bare.bml",
      [document(configProfileType("0.2"), "/project/blocks/com/machineblocks/bml/core/ConfigProfile.bml")],
      { mbLibPath: "/mb" },
    );
    expect(result.diagnostics ?? []).toEqual([]);
    expect(result.files[0]?.content ?? "").toContain(
      'function mb__com__example__bml__config__Bare__func__only() = [\n    ["printerLayerHeight", 0.2]\n];',
    );
  });

  it("lets an authored profile value win over a resolved type default", () => {
    const result = render(
      configSet(
        "Bare",
        "com.example.bml.config",
        '<mbcore:ConfigProfile bml:id="only" name="Only" printerLayerHeight="0.3" />',
      ),
      "/project/blocks/com/example/bml/config/Bare.bml",
      [document(configProfileType("0.2"), "/project/blocks/com/machineblocks/bml/core/ConfigProfile.bml")],
      { mbLibPath: "/mb" },
    );
    expect(result.diagnostics ?? []).toEqual([]);
    expect(result.files[0]?.content ?? "").toContain(
      'function mb__com__example__bml__config__Bare__func__only() = [\n    ["printerLayerHeight", 0.3]\n];',
    );
  });

  it("reports a missing id, a duplicate id, and an empty set", () => {
    const missing = render(
      configSet("Bare", "com.example.bml.config", '<mbcore:ConfigProfile name="Only" printerLayerHeight="0.1" />'),
      "/project/blocks/com/example/bml/config/Bare.bml",
      [],
      { mbLibPath: "/mb" },
    );
    expect(missing.files).toEqual([]);
    expect(missing.diagnostics?.map((diagnostic) => diagnostic.code)).toEqual(["MB_CONFIG_PROFILE_INCOMPLETE"]);

    const duplicate = render(
      configSet(
        "Bare",
        "com.example.bml.config",
        '<mbcore:ConfigProfile bml:id="only" name="A" /><mbcore:ConfigProfile bml:id="only" name="B" />',
      ),
      "/project/blocks/com/example/bml/config/Bare.bml",
      [],
      { mbLibPath: "/mb" },
    );
    expect(duplicate.files).toEqual([]);
    expect(duplicate.diagnostics?.map((diagnostic) => diagnostic.code)).toEqual(["MB_CONFIG_PROFILE_INCOMPLETE"]);

    const empty = render(
      configSet("Bare", "com.example.bml.config", ""),
      "/project/blocks/com/example/bml/config/Bare.bml",
      [],
      { mbLibPath: "/mb" },
    );
    expect(empty.files).toEqual([]);
    expect(empty.diagnostics?.map((diagnostic) => diagnostic.code)).toEqual(["MB_CONFIG_PROFILE_INCOMPLETE"]);
  });

  it("reports a missing ConfigSet when neither the project nor core provides one", () => {
    const registry = new TypeRegistry();
    expect(resolveConfigSet(registry, "/repo/blocks")).toEqual({
      ok: false,
      code: "MB_CONFIG_SET_MISSING",
      message: "No concrete ConfigSet in the project or in @machineblocks/core.",
    });
  });
});

function abstractConfigSet(): string {
  return `<?xml version="1.0"?>
<mbcore:ConfigSet xmlns="http://blockml.org/bml"
  xmlns:bml="org.blockml.bml.annotation.BmlAnnotation"
  xmlns:mbcore="com.machineblocks.bml.core">
  <baseType>mbcore:Block</baseType>
  <is>A collection of config profiles</is>
  <abstract>true</abstract>
</mbcore:ConfigSet>`;
}

function configProfileType(printerLayerHeight?: string): string {
  const value = printerLayerHeight === undefined ? "" : `<value>${printerLayerHeight}</value>`;
  return `<?xml version="1.0"?>
<mbcore:ConfigProfile xmlns="http://blockml.org/bml"
  xmlns:mbcore="com.machineblocks.bml.core"
  xmlns:type="org.blockml.bml.type"
  xmlns:unit="org.blockml.bml.unit">
  <baseType>mbcore:Block</baseType>
  <is>A config profile</is>
  <properties>
    <printerLayerHeight type="type:Decimal(unit:Millimeter)">${value}</printerLayerHeight>
  </properties>
</mbcore:ConfigProfile>`;
}
