import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import { parse } from "@blockml/parser";
import { TypeRegistry } from "@blockml/framework";
import { buildRenderSession, createRenderContext } from "@blockml/compiler";
import type { BomDocument } from "@blockml/bom";
import { BlockRenderEngine } from "@blockml/block-render-engine";
import {
  MachineBlocksScadRenderTarget,
  customizerBindings,
  type BindingPlan,
  type PropertyBinding,
} from "@machineblocks/scad-render-target";
import { encodeDefines, formatScad, parseScadLiteral, type ScadValue } from "@machineblocks/scad-render-target/customizer";
import { SHOP_FQN, SHOP_OPTIONS, shopDocument, OUT, at } from "./shop-fixture.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const RULES = join(HERE, "../blocks/com/machineblocks/bml/target/scad");

const AUTO = `<mbt:Auto xmlns="http://blockml.org/bml" xmlns:mbt="com.machineblocks.bml.type" xmlns:type="org.blockml.bml.type">
  <baseType>type:Block</baseType>
  <is>Auto</is>
  <properties>
    <value type="type:Text"><value>Auto</value></value>
  </properties>
</mbt:Auto>
`;

const OFFSET_XY = `<mbt:OffsetXY xmlns="http://blockml.org/bml" xmlns:mbt="com.machineblocks.bml.type" xmlns:type="org.blockml.bml.type">
  <baseType>type:Block</baseType>
  <is>Offset</is>
  <properties>
    <x type="type:Decimal" />
    <y type="type:Decimal" />
  </properties>
</mbt:OffsetXY>
`;

const BEVEL = `<mbt:Bevel xmlns="http://blockml.org/bml" xmlns:mbt="com.machineblocks.bml.type" xmlns:type="org.blockml.bml.type">
  <baseType>type:Block</baseType>
  <is>Bevel</is>
  <properties>
    <sw type="mbt:OffsetXY" />
    <nw type="mbt:OffsetXY" />
    <ne type="mbt:OffsetXY" />
    <se type="mbt:OffsetXY" />
  </properties>
</mbt:Bevel>
`;

const HOLE_TYPE = `<mbt:HoleType xmlns="http://blockml.org/bml" xmlns:bml="org.blockml.bml.annotation.BmlAnnotation" xmlns:mbt="com.machineblocks.bml.type">
  <baseType>mbt:MBEnum(org.blockml.bml.type.Text)</baseType>
  <aggregations>
    <values override="true">
      <composition>
        <mbt:HoleType bml:id="Axle" value="axle" />
        <mbt:HoleType bml:id="Pin" value="pin" />
      </composition>
    </values>
  </aggregations>
</mbt:HoleType>
`;

const FALSE = `<type:False xmlns="http://blockml.org/bml" xmlns:type="org.blockml.bml.type">
  <baseType>type:Block</baseType>
  <is>False</is>
  <properties>
    <value type="type:Boolean"><value>false</value></value>
  </properties>
</type:False>
`;

const BASE = `<bricks:Base xmlns="http://blockml.org/bml"
  xmlns:bricks="com.machineblocks.bml.bricks"
  xmlns:mbcore="com.machineblocks.bml.core"
  xmlns:mbt="com.machineblocks.bml.type"
  xmlns:type="org.blockml.bml.type">
  <baseType>mbcore:Block</baseType>
  <is>A base with inherited properties</is>
  <properties>
    <name type="type:Text" />
    <offset type="mbt:OffsetXYZ">
      <value>{x:0,y:0,z:0}</value>
    </offset>
  </properties>
</bricks:Base>
`;

const COMPOSITE = `<bricks:Sample xmlns="http://blockml.org/bml"
  xmlns:bml="org.blockml.bml.annotation.BmlAnnotation"
  xmlns:bricks="com.machineblocks.bml.bricks"
  xmlns:mbcore="com.machineblocks.bml.core"
  xmlns:mbt="com.machineblocks.bml.type"
  xmlns:mbunit="com.machineblocks.bml.unit"
  xmlns:type="org.blockml.bml.type">
  <baseType>bricks:Base</baseType>
  <is>A composite customizer sample</is>
  <properties>
    <size type="mbt:SizeXYZ">
      <value>{x:2,y:4,z:3}</value>
    </size>
    <baseColor type="type:Color">
      <value>#EAC645</value>
    </baseColor>
    <holeType type="mbt:HoleType">
      <value>Pin</value>
    </holeType>
    <grilleDepth type="type:Decimal">
      <value>1</value>
    </grilleDepth>
    <grilleHalf type="type:Decimal">
      <value>\${ grilleDepth / 2 }</value>
    </grilleHalf>
    <recessDepth type="mbt:Auto | type:Decimal">
      <value>Auto</value>
    </recessDepth>
    <plates type="mbt:Auto | type:Decimal">
      <value>2</value>
    </plates>
    <bevel type="mbt:Bevel">
      <value>{sw:{x:0,y:0},nw:{x:0,y:0},ne:{x:1,y:2},se:{x:3,y:4}}</value>
    </bevel>
    <text type="type:Boolean.False | type:Text">
      <value>false</value>
    </text>
    <label type="type:Boolean.False | type:Text">
      <value>Hi</value>
    </label>
    <holeXYGridOffsetZ type="type:Decimal(mbunit:MBU) | mbt:AxisXY(type:Decimal(mbunit:MBU))">
      <value>3.5</value>
    </holeXYGridOffsetZ>
    <perAxis type="type:Decimal | mbt:AxisXY(type:Decimal)">
      <value>{x:3,y:4}</value>
    </perAxis>
    <shift type="type:Boolean | mbt:AxisXYZ(type:Boolean)">
      <value>true</value>
    </shift>
    <holeXYZType type="mbt:HoleType | mbt:AxisXYZ(mbt:HoleType)">
      <value>Pin</value>
    </holeXYZType>
    <edge type="mbt:HoleType | mbt:AxisXY(mbt:HoleType)">
      <value>{x:"Pin",y:"Axle"}</value>
    </edge>
    <diameter type="mbt:Auto | type:Decimal | mbt:AxisXYZ(type:Decimal)">
      <value>Auto</value>
    </diameter>
    <empty type="type:Decimal" />
  </properties>
  <aggregations>
    <_parts override="true">
      <composition>
        <mbcore:NativeBlock bml:id="left" size="\${ size }" />
        <mbcore:NativeBlock bml:id="right" size="\${ size }" />
      </composition>
    </_parts>
  </aggregations>
</bricks:Sample>
`;

const LEAF = `<bricks:Leaf xmlns="http://blockml.org/bml"
  xmlns:bricks="com.machineblocks.bml.bricks"
  xmlns:mbcore="com.machineblocks.bml.core"
  xmlns:mbt="com.machineblocks.bml.type"
  xmlns:type="org.blockml.bml.type">
  <baseType>bricks:Base</baseType>
  <is>A leaf customizer sample</is>
  <properties>
    <size type="mbt:SizeXYZ">
      <value>{x:2,y:4,z:3}</value>
    </size>
    <baseReliefCut type="type:Boolean">
      <value>true</value>
    </baseReliefCut>
    <grilleDepth type="type:Decimal">
      <value>1</value>
    </grilleDepth>
    <grilleHalf type="type:Decimal">
      <value>\${ grilleDepth / 2 }</value>
    </grilleHalf>
    <unused type="type:Decimal">
      <value>7</value>
    </unused>
  </properties>
  <aggregations>
    <_parts override="true">
      <composition>
        <mbcore:NativeBlock size="\${ size }" reliefCut="\${ baseReliefCut }" grilleDepth="\${ grilleHalf }" baseCutoutType="Standard" />
      </composition>
    </_parts>
  </aggregations>
</bricks:Leaf>
`;

const SHOP_CONFIG = {
  configSet: SHOP_FQN,
  profiles: [
    { id: "draft", name: "Draft" },
    { id: "final", name: "Final" },
  ],
  defaultProfile: "draft",
  variable: "configProfile",
};

const SET = `<sets:Kit xmlns="http://blockml.org/bml"
  xmlns:sets="com.example.bml.sets"
  xmlns:mbcore="com.machineblocks.bml.core">
  <baseType>mbcore:Set</baseType>
  <is>A set</is>
</sets:Kit>
`;

function document(source: string, filePath: string): BomDocument {
  const parsed = parse(source, { filePath: at(filePath) });
  if (!parsed.document) {
    throw new Error(parsed.diagnostics.map((diagnostic) => diagnostic.message).join("\n"));
  }
  return parsed.document;
}

function registryWith(source: string, filePath: string): TypeRegistry {
  const registry = new TypeRegistry();
  registry.register(shopDocument());
  registry.register(document(AUTO, "auto.bml"));
  registry.register(document(OFFSET_XY, "offset.bml"));
  registry.register(document(BEVEL, "bevel.bml"));
  registry.register(document(HOLE_TYPE, "hole-type.bml"));
  const falseConstant = document(FALSE, "false.bml");
  falseConstant.block.type = "org.blockml.bml.type.Boolean.False";
  registry.register(falseConstant);
  for (const rule of ["AxisComponents", "TypeSplit", "SentinelToggle", "CustomizerRules"]) {
    registry.register(document(readFileSync(join(RULES, `${rule}.bml`), "utf8"), `${rule}.bml`));
  }
  registry.register(document(BASE, "base.bml"));
  registry.register(document(source, filePath));
  return registry;
}

function compiled(source: string, filePath: string, fqn: string): { content: string; plan: BindingPlan } {
  const registry = registryWith(source, filePath);
  const session = buildRenderSession({
    typeRegistry: registry,
    targetName: "machineblocks-v3-scad",
    scopeKind: "document",
    sourceFilePath: at(filePath),
    outputBasePath: OUT,
  });
  const target = new MachineBlocksScadRenderTarget(new BlockRenderEngine());
  const result = target.render({ scope: { kind: "document" }, targetOptions: SHOP_OPTIONS }, createRenderContext(session));
  expect(result.diagnostics ?? []).toEqual([]);
  const block = registry.get(fqn)?.block;
  if (!block) {
    throw new Error(`${fqn} is not registered.`);
  }
  const bindings = customizerBindings(block, registry, { configSet: SHOP_FQN });
  if (!bindings.ok) {
    throw new Error(`${bindings.code}: ${bindings.message}`);
  }
  return { content: result.files?.[0]?.content ?? "", plan: bindings.plan };
}

/** Top-level assignments between Customization and Hidden, parsed back into ScadValues. */
function customizerAssignments(content: string): Record<string, ScadValue> {
  const start = content.indexOf("/* Customization */");
  const end = content.indexOf("/* [Hidden] */");
  const assignments: Record<string, ScadValue> = {};
  for (const line of content.slice(start, end).split("\n")) {
    const match = /^([A-Za-z_][A-Za-z0-9_]*) = (.*)$/.exec(line);
    if (!match?.[1] || match[2] === undefined) {
      continue;
    }
    const value = literalBeforeSemicolon(match[2]);
    if (value === undefined) {
      throw new Error(`Cannot parse ${line}`);
    }
    assignments[match[1]] = value;
  }
  return assignments;
}

function literalBeforeSemicolon(text: string): ScadValue | undefined {
  for (let index = text.indexOf(";"); index >= 0; index = text.indexOf(";", index + 1)) {
    const rest = text.slice(index + 1);
    const value = parseScadLiteral(text.slice(0, index));
    if (value !== undefined && /^\s*(\/\/.*)?$/.test(rest)) {
      return value;
    }
  }
  return undefined;
}

function entry(plan: BindingPlan, name: string): PropertyBinding {
  const found = plan.properties.find((property) => property.name === name);
  if (!found) {
    throw new Error(`${name} is not in the plan.`);
  }
  return found;
}

/** Defines for the default value of every bound property, plus the informative plan variables. */
function expectInvariant(content: string, plan: BindingPlan): void {
  const values: Record<string, unknown> = {};
  for (const property of plan.properties) {
    if (property.status === "bound") {
      expect(property.value).toBeDefined();
      values[property.name] = property.value;
    }
  }
  const encoded = encodeDefines(plan, values, { configProfile: plan.config?.defaultProfile });
  expect(encoded.errors).toEqual([]);
  expect(encoded.ignored).toEqual([]);
  expect(encoded.defines.configProfile).toBe(plan.config?.defaultProfile);
  const variables = Object.fromEntries(plan.variables.map((variable) => [variable.name, variable.value]));
  const assignments = customizerAssignments(content);
  expect(Object.keys(assignments).some((name) => name.startsWith("hlp_"))).toBe(false);
  expect({ ...variables, ...encoded.defines }).toEqual(assignments);
  for (const property of plan.properties) {
    if (property.status === "bound") {
      for (const [variable, value] of Object.entries(property.defaults ?? {})) {
        expect(encoded.defines[variable]).toEqual(value);
      }
    }
  }
}

describe("customizerBindings on the composite path", () => {
  const { content, plan } = compiled(COMPOSITE, "sample.bml", "com.machineblocks.bml.bricks.Sample");

  it("lists every effective property with its status", () => {
    expect(plan.version).toBe(1);
    expect(plan.block).toBe("com.machineblocks.bml.bricks.Sample");
    expect(plan.path).toBe("composite");
    expect(plan.properties.map((property) => [property.name, property.status])).toEqual([
      ["name", "notEmitted"],
      ["offset", "notEmitted"],
      ["size", "bound"],
      ["baseColor", "bound"],
      ["holeType", "bound"],
      ["grilleDepth", "bound"],
      ["grilleHalf", "derived"],
      ["recessDepth", "bound"],
      ["plates", "bound"],
      ["bevel", "bound"],
      ["text", "bound"],
      ["label", "bound"],
      ["holeXYGridOffsetZ", "bound"],
      ["perAxis", "bound"],
      ["shift", "bound"],
      ["holeXYZType", "bound"],
      ["edge", "bound"],
      ["diameter", "bound"],
      ["empty", "notEmitted"],
    ]);
    expect(entry(plan, "offset").declaredBy).toBe("com.machineblocks.bml.bricks.Base");
    expect(entry(plan, "size").declaredBy).toBe("com.machineblocks.bml.bricks.Sample");
    expect(entry(plan, "grilleHalf").expression).toBe("grilleDepth / 2");
    expect(plan.variables).toEqual([{ name: "configProfile", value: "draft", source: "config" }]);
    expect(plan.config).toEqual(SHOP_CONFIG);
  });

  it("selects a config profile by id and rejects an unknown one", () => {
    expect(encodeDefines(plan, {}, { configProfile: "final" })).toEqual({
      defines: { configProfile: "final" },
      ignored: [],
      errors: [],
    });
    const unknown = encodeDefines(plan, { grilleDepth: 2 }, { configProfile: "coarse" });
    expect(unknown.defines).toEqual({ grilleDepth: 2 });
    expect(unknown.errors).toEqual([
      {
        source: "config",
        property: "configProfile",
        message: `configProfile: ${SHOP_FQN} has no profile coarse. Expected one of: draft, final.`,
      },
    ]);
    const { config: _config, ...withoutConfig } = plan;
    expect(encodeDefines(withoutConfig, {}, { configProfile: "draft" }).errors).toEqual([
      expect.objectContaining({ source: "config", property: "configProfile" }),
    ]);
  });

  it("carries the projection of each bound property", () => {
    expect(entry(plan, "size").binding).toEqual({
      kind: "direct",
      variable: "size",
      codec: { kind: "scalar", type: "com.machineblocks.bml.type.SizeXYZ", shape: { kind: "vector", vectorFields: ["x", "y", "z"] } },
    });
    expect(entry(plan, "baseColor").binding).toMatchObject({ kind: "direct", codec: { color: true } });
    expect(entry(plan, "holeType").binding).toMatchObject({
      kind: "direct",
      codec: { enum: [{ id: "Axle", token: "axle" }, { id: "Pin", token: "pin" }] },
    });
    const bevel = entry(plan, "bevel").binding;
    expect(bevel).toMatchObject({ kind: "typeSplit", type: "com.machineblocks.bml.type.Bevel", hidden: "hlp_bevel" });
    expect(bevel?.kind === "typeSplit" ? bevel.fields.map((field) => [field.variable, field.field]) : []).toEqual([
      ["bevel0", "sw"],
      ["bevel1", "nw"],
      ["bevel2", "ne"],
      ["bevel3", "se"],
    ]);
    expect(entry(plan, "holeXYGridOffsetZ").binding).toEqual({ kind: "axisVector", variable: "holeXYGridOffsetZ", axes: ["x", "y"] });
    expect(entry(plan, "shift").binding).toMatchObject({ kind: "axisComponents", element: "boolean", hidden: "hlp_shift" });
    expect(entry(plan, "holeXYZType").binding).toMatchObject({
      kind: "axisComponents",
      element: "enum",
      options: [{ id: "Axle", token: "axle" }, { id: "Pin", token: "pin" }],
    });
    expect(entry(plan, "recessDepth").binding).toMatchObject({
      kind: "sentinelToggle",
      checkbox: "recessDepthAuto",
      variable: "recessDepth",
      hidden: "hlp_recessDepthResolved",
      checkboxSelects: "sentinel",
      sentinelType: "com.machineblocks.bml.type.Auto",
      sentinelValue: "auto",
      valueKind: "number",
      inactiveDefault: 0,
    });
    expect(entry(plan, "text").binding).toMatchObject({
      kind: "sentinelToggle",
      checkbox: "textOn",
      checkboxSelects: "value",
      sentinelValue: false,
      valueKind: "string",
      inactiveDefault: "",
    });
    expect(entry(plan, "diameter").binding).toMatchObject({ kind: "direct" });
  });

  it("encodes the defaults into the top-level assignments of the customizer section", () => {
    expectInvariant(content, plan);
  });

  it("encodes changed values the way the writer writes them", () => {
    const result = encodeDefines(plan, {
      size: { x: 4, y: 2, z: 3 },
      holeType: "Axle",
      recessDepth: 1.5,
      plates: "Auto",
      text: "MB",
      label: false,
      bevel: { sw: { x: 1, y: 1 }, nw: { x: 0, y: 0 }, ne: { x: 0, y: 0 }, se: { x: 2, y: 0.5 } },
      holeXYGridOffsetZ: { x: 1, y: 2 },
      shift: { x: true, y: false, z: true },
      holeXYZType: "axle",
      edge: { x: "Axle", y: "pin" },
      diameter: { x: 1, y: 2, z: 3 },
      baseColor: "#FF0000",
    });
    expect(result.errors).toEqual([]);
    expect(result.ignored).toEqual([]);
    expect(result.defines).toEqual({
      size: [4, 2, 3],
      holeType: "axle",
      recessDepthAuto: false,
      recessDepth: 1.5,
      platesAuto: true,
      plates: 0,
      textOn: true,
      text: "MB",
      labelOn: false,
      label: "",
      bevel0: [1, 1],
      bevel1: [0, 0],
      bevel2: [0, 0],
      bevel3: [2, 0.5],
      holeXYGridOffsetZ: [1, 2],
      shiftX: true,
      shiftY: false,
      shiftZ: true,
      holeXYZTypeX: "axle",
      holeXYZTypeY: "axle",
      holeXYZTypeZ: "axle",
      edgeX: "axle",
      edgeY: "pin",
      diameter: [1, 2, 3],
      baseColor: "#FF0000",
    });
  });

  it("reports values that do not fit and ignores properties without a binding", () => {
    const result = encodeDefines(plan, {
      holeType: "Drill",
      size: { x: 4, y: 2 },
      recessDepth: "deep",
      shift: { x: true, y: 1, z: true },
      holeXYGridOffsetZ: "wide",
      bevel: 3,
      grilleHalf: 2,
      name: "Brick",
      missing: 1,
      grilleDepth: 2,
    });
    expect(result.defines).toEqual({ grilleDepth: 2 });
    expect(result.errors.map((error) => error.property)).toEqual([
      "holeType",
      "size",
      "recessDepth",
      "shift",
      "holeXYGridOffsetZ",
      "bevel",
    ]);
    expect(result.errors.every((error) => error.source === "property")).toBe(true);
    expect(result.errors[0]?.message).toContain("holeType:");
    expect(result.errors[0]?.message).toContain("Drill");
    expect(result.ignored).toEqual([
      { property: "grilleHalf", status: "derived", reason: "The module computes the value; -D cannot change it." },
      expect.objectContaining({ property: "name", status: "notEmitted" }),
      expect.objectContaining({ property: "missing", status: "unknown" }),
    ]);
  });
});

describe("customizerBindings on the leaf path", () => {
  const { content, plan } = compiled(LEAF, "leaf.bml", "com.machineblocks.bml.bricks.Leaf");

  it("binds properties that reach a NativeBlock setting and keeps renamed variables", () => {
    expect(plan.path).toBe("leaf");
    expect(plan.properties.map((property) => [property.name, property.status, property.feeds])).toEqual([
      ["name", "notEmitted", undefined],
      ["offset", "notEmitted", undefined],
      ["size", "bound", ["size"]],
      ["baseReliefCut", "bound", ["reliefCut"]],
      ["grilleDepth", "bound", ["grilleDepth"]],
      ["grilleHalf", "derived", undefined],
      ["unused", "notEmitted", undefined],
    ]);
    expect(entry(plan, "baseReliefCut").binding).toMatchObject({ kind: "direct", variable: "baseReliefCut" });
    expect(entry(plan, "unused").reason).toContain("No NativeBlock setting reads it");
    expect(plan.variables).toEqual([
      { name: "configProfile", value: "draft", source: "config" },
      { name: "unused", value: 7, source: "property" },
      { name: "baseCutoutType", value: "Standard", source: "native" },
    ]);
    expect(plan.config).toEqual(SHOP_CONFIG);
  });

  it("encodes the defaults into the top-level assignments of the customizer section", () => {
    expectInvariant(content, plan);
  });

  it("encodes the example change", () => {
    expect(encodeDefines(plan, { size: { x: 4, y: 2, z: 3 } })).toEqual({
      defines: { size: [4, 2, 3] },
      ignored: [],
      errors: [],
    });
  });
});

describe("customizerBindings outside the block path", () => {
  it("returns MB_BINDINGS_UNSUPPORTED for a Set", () => {
    const registry = registryWith(SET, "kit.bml");
    const block = registry.get("com.example.bml.sets.Kit")?.block;
    expect(block).toBeDefined();
    const result = block ? customizerBindings(block, registry, { configSet: SHOP_FQN }) : undefined;
    expect(result).toMatchObject({ ok: false, code: "MB_BINDINGS_UNSUPPORTED" });
  });
});

describe("SCAD literals", () => {
  it("prints and parses back the values the writer emits", () => {
    const values: ScadValue[] = [0.375, -2, true, false, null, "RBNo3.1 Black", 'a "b" \\ c', [[0, 0], [1, 2]], []];
    for (const value of values) {
      expect(parseScadLiteral(formatScad(value))).toEqual(value);
    }
    expect(formatScad(null)).toBe("undef");
    expect(formatScad([1, "x"])).toBe('[1, "x"]');
    expect(parseScadLiteral("auto")).toBeUndefined();
    expect(parseScadLiteral("[1, ")).toBeUndefined();
  });
});

describe("@machineblocks/scad-render-target/customizer", () => {
  it("bundles for the browser without node or @blockml imports", async () => {
    const result = await build({
      entryPoints: [join(HERE, "../src/customizer.ts")],
      bundle: true,
      platform: "browser",
      format: "esm",
      write: false,
      metafile: true,
      logLevel: "silent",
    });
    const inputs = Object.keys(result.metafile.inputs);
    expect(inputs.every((input) => input.includes("machineblocks-scad-render-target/src/"))).toBe(true);
    expect(inputs.some((input) => input.includes("@blockml") || input.startsWith("node:"))).toBe(false);
    const text = result.outputFiles[0]?.text ?? "";
    expect(text).not.toMatch(/from\s+["'](node:|@blockml\/)/);
    expect(text).toContain("encodeDefines");
  });
});
