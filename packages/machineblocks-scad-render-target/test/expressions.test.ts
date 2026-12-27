import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parse } from "@blockml/parser";
import { TypeRegistry } from "@blockml/framework";
import { buildRenderSession, createRenderContext } from "@blockml/compiler";
import type { BomDocument, PropertyDefinition } from "@blockml/bom";
import { BlockRenderEngine } from "@blockml/block-render-engine";
import { MachineBlocksScadRenderTarget, RENDER_TARGET_VERSION, serializeLiteral } from "@machineblocks/scad-render-target";
import { lowerExpression, type LowerScope } from "../src/lower.js";
import { orderByDependencies, referencedNames } from "@machineblocks/render";
import { SHOP_OPTIONS, shopDocument, OUT, at } from "./shop-fixture.js";

const MBT = `xmlns="http://blockml.org/bml" xmlns:bml="org.blockml.bml.annotation.BmlAnnotation" xmlns:mbt="com.machineblocks.bml.type" xmlns:type="org.blockml.bml.type"`;

function enumType(name: string, members: Record<string, string>): string {
  const values = Object.entries(members)
    .map(([id, value]) => `        <mbt:${name} bml:id="${id}" value="${value}" />`)
    .join("\n");
  return `<mbt:${name} ${MBT}>
  <baseType>mbt:MBEnum(org.blockml.bml.type.Text)</baseType>
  <aggregations>
    <values override="true">
      <composition>
${values}
      </composition>
    </values>
  </aggregations>
</mbt:${name}>`;
}

const CONNECTOR = `<mbt:Connector ${MBT}>
  <baseType>type:StructType</baseType>
  <properties>
    <face type="mbt:Face" />
    <axis type="mbt:Axis" />
    <gender type="mbt:Gender" />
    <align type="mbt:Align" />
    <padStart type="type:Integer" />
    <padEnd type="type:Integer" />
  </properties>
</mbt:Connector>`;

const NATIVE_SOURCE = `<mbcore:NativeBlock ${MBT} xmlns:mbcore="com.machineblocks.bml.core">
  <is>Native</is>
  <properties>
    <size type="mbt:SizeXYZ"><value>{x:1,y:1,z:1}</value></size>
    <baseColor type="type:Color"><value>#5296D5</value></baseColor>
    <connectors type="type:Boolean.False | mbt:Connector[]"><value>false</value></connectors>
    <textFace type="mbt:Face"><value>YNeg</value></textFace>
  </properties>
</mbcore:NativeBlock>`;

function document(source: string, filePath: string): BomDocument {
  const parsed = parse(source, { filePath: at(filePath) });
  if (!parsed.document) {
    throw new Error(parsed.diagnostics.map((diagnostic) => diagnostic.message).join("\n"));
  }
  return parsed.document;
}

function types(): BomDocument[] {
  return [
    document(enumType("Face", { XNeg: "x-", XPos: "x+", YNeg: "y-", YPos: "y+" }), "com/machineblocks/bml/type/Face.bml"),
    document(enumType("Axis", { X: "x", Y: "y", Z: "z" }), "com/machineblocks/bml/type/Axis.bml"),
    document(enumType("Gender", { Male: "male", Female: "female" }), "com/machineblocks/bml/type/Gender.bml"),
    document(enumType("Align", { Start: "start", Center: "center", End: "end" }), "com/machineblocks/bml/type/Align.bml"),
    document(CONNECTOR, "com/machineblocks/bml/type/Connector.bml"),
    document(NATIVE_SOURCE, "com/machineblocks/bml/core/NativeBlock.bml"),
  ];
}

function registry(): TypeRegistry {
  const types_ = new TypeRegistry();
  for (const type of types()) {
    types_.register(type);
  }
  return types_;
}

function nativeProperty(registry_: TypeRegistry, name: string): PropertyDefinition {
  const member = registry_.get("com.machineblocks.bml.core.NativeBlock")?.block.members.find(
    (candidate) => candidate.kind === "property" && candidate.name === name,
  );
  if (!member || member.kind !== "property") {
    throw new Error(`NativeBlock fixture has no ${name}`);
  }
  return member;
}

const plain: LowerScope = {
  properties: new Map([
    ["a", { typeFqn: "org.blockml.bml.type.Boolean" }],
    ["b", { typeFqn: "org.blockml.bml.type.Boolean" }],
    ["c", { typeFqn: "org.blockml.bml.type.Boolean" }],
    ["xs", { typeFqn: "org.blockml.bml.type.Integer[]" }],
  ]),
  locals: new Set(["x", "y"]),
};

function typed(name: string): LowerScope {
  const types_ = registry();
  const property = nativeProperty(types_, name);
  return {
    properties: new Map([
      ["colorA", { typeFqn: "org.blockml.bml.type.Color" }],
      ["colorB", { typeFqn: "org.blockml.bml.type.Color" }],
      ["columns", { typeFqn: "org.blockml.bml.type.Integer" }],
      ["rows", { typeFqn: "org.blockml.bml.type.Integer" }],
    ]),
    locals: new Set(["x", "y"]),
    registry: types_,
    typeFqn: property.typeFqn || undefined,
    type: property.type,
  };
}

describe("extended expressions", () => {
  it("passes operators, unary, conditional, and index through", () => {
    expect(lowerExpression("(x + y) % 2 == 0 ? a : b", plain)).toEqual({
      ok: true,
      scad: "((((x + y) % 2) == 0) ? a : b)",
      constant: false,
    });
    expect(lowerExpression("!a && b || c", plain)).toEqual({ ok: true, scad: "((!a && b) || c)", constant: false });
    expect(lowerExpression("-x", plain)).toEqual({ ok: true, scad: "-x", constant: false });
    expect(lowerExpression("-(x + y)", plain)).toEqual({ ok: true, scad: "-(x + y)", constant: false });
    expect(lowerExpression("x - 1", plain)).toEqual({ ok: true, scad: "(x - 1)", constant: false });
    expect(lowerExpression("xs[0]", plain)).toEqual({ ok: true, scad: "xs[0]", constant: false });
  });

  it("folds constant operators and picks the branch of a constant test", () => {
    expect(lowerExpression("true ? 1 : 2", plain)).toEqual({ ok: true, scad: "1", constant: true });
    expect(lowerExpression("7 % 3", plain)).toEqual({ ok: true, scad: "1", constant: true });
    expect(lowerExpression("true && !false", plain)).toEqual({ ok: true, scad: "true", constant: true });
    expect(lowerExpression("-(2 + 3)", plain)).toEqual({ ok: true, scad: "-5", constant: true });
    expect(lowerExpression("1 < 2 ? x : y", plain)).toEqual({ ok: true, scad: "x", constant: false });
    expect(lowerExpression("[4, 5][1]", plain)).toEqual({ ok: true, scad: "5", constant: true });
  });

  it("gives both branches the expected type", () => {
    expect(lowerExpression("x > 0 ? XNeg : YPos", typed("textFace"))).toEqual({
      ok: true,
      scad: '((x > 0) ? "x-" : "y+")',
      constant: false,
    });
    expect(lowerExpression("(x + y) % 2 == 0 ? colorA : colorB", typed("baseColor"))).toMatchObject({
      ok: true,
      scad: "((((x + y) % 2) == 0) ? colorA : colorB)",
    });
    expect(
      lowerExpression("x > 0 ? [{face: XNeg, axis: Z, gender: Female}] : []", typed("connectors")),
    ).toEqual({ ok: true, scad: '((x > 0) ? [["x-", "z", "female"]] : [])', constant: false });
  });

  it("writes struct fields in model order and keeps given optional fields", () => {
    expect(
      lowerExpression("x > 0 ? [{gender: Male, face: XPos, axis: Y, align: Center, padStart: 1}] : []", typed("connectors")),
    ).toMatchObject({ ok: true, scad: '((x > 0) ? [["x+", "y", "male", "center", 1]] : [])' });
    expect(lowerExpression("x > 0 ? [{face: XPos, axis: Y, align: Center}] : []", typed("connectors"))).toMatchObject({
      ok: false,
      message: "Expression object is missing gender.",
    });
  });

  it("maps #lists.concat onto the list arm of the target union", () => {
    const source =
      "#lists.concat(x > 0 ? [{face: XNeg, axis: Z, gender: Female}] : [], x < columns - 1 ? [{face: XPos, axis: Z, gender: Male}] : [])";
    expect(lowerExpression(source, typed("connectors"))).toEqual({
      ok: true,
      scad: 'concat(((x > 0) ? [["x-", "z", "female"]] : []), ((x < (columns - 1)) ? [["x+", "z", "male"]] : []))',
      constant: false,
    });
  });

  it("maps the other #lists capabilities", () => {
    expect(lowerExpression("#lists.size(xs)", plain)).toMatchObject({ ok: true, scad: "len(xs)" });
    expect(lowerExpression("#lists.isEmpty(xs)", plain)).toMatchObject({ ok: true, scad: "(len(xs) == 0)" });
    expect(lowerExpression("#lists.first(xs)", plain)).toMatchObject({ ok: true, scad: "xs[0]" });
    expect(lowerExpression("#lists.get(xs, x)", plain)).toMatchObject({ ok: true, scad: "xs[x]" });
    expect(lowerExpression("#lists.last(xs)", plain)).toMatchObject({
      ok: true,
      scad: "(let (gen_list = xs) gen_list[len(gen_list) - 1])",
    });
    expect(lowerExpression("#lists.contains(xs, x)", plain)).toMatchObject({
      ok: true,
      scad: "(len([for (gen_item = xs) if (gen_item == x) gen_item]) > 0)",
    });
    expect(lowerExpression("#lists.sequence(0, x, 2)", plain)).toMatchObject({
      ok: true,
      scad: "[for (gen_item = [0 : 2 : x]) gen_item]",
    });
    expect(lowerExpression("#lists.sequence(x, y)", plain)).toMatchObject({
      ok: true,
      scad: "[for (gen_item = [x : ((x <= y) ? 1 : -1) : y]) gen_item]",
    });
    expect(lowerExpression("#lists.size(xs, 1)", plain)).toMatchObject({ ok: false, code: "BML_FUNCTION_NO_RUNTIME_IMPL" });
    expect(lowerExpression("#lists.reverse(xs)", plain)).toMatchObject({ ok: false, code: "BML_FUNCTION_NO_RUNTIME_IMPL" });
  });

  it("orders a property whose dependency sits only inside a ternary branch", () => {
    const ordered = orderByDependencies([
      { name: "label", deps: referencedNames("flag ? -width : [1, 2][depth]") },
      { name: "width", deps: new Set<string>() },
      { name: "depth", deps: new Set<string>() },
      { name: "flag", deps: new Set<string>() },
    ]);
    expect(ordered.ok).toBe(true);
    const names = ordered.ok ? ordered.items.map((item) => item.name) : [];
    expect(names.indexOf("label")).toBeGreaterThan(names.indexOf("width"));
    expect(names.indexOf("label")).toBeGreaterThan(names.indexOf("depth"));
    expect(names.indexOf("label")).toBeGreaterThan(names.indexOf("flag"));
  });

  it("reads the render target version from package.json", () => {
    const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
    expect(RENDER_TARGET_VERSION).toBe(manifest.version);
  });
});

const NAMESPACES = `xmlns="http://blockml.org/bml"
  xmlns:bml="org.blockml.bml.annotation.BmlAnnotation"
  xmlns:type="org.blockml.bml.type"
  xmlns:mbcore="com.machineblocks.bml.core"
  xmlns:mbt="com.machineblocks.bml.type"
  xmlns:ex="com.example.bml.examples"`;

function render(source: string, filePath: string) {
  const types_ = new TypeRegistry();
  types_.register(shopDocument());
  for (const type of types()) {
    types_.register(type);
  }
  types_.register(document(source, filePath));
  const session = buildRenderSession({
    typeRegistry: types_,
    targetName: "machineblocks-v3-scad",
    scopeKind: "document",
    sourceFilePath: at(filePath),
    outputBasePath: OUT,
  });
  const target = new MachineBlocksScadRenderTarget(new BlockRenderEngine());
  return target.render({ scope: { kind: "document" }, targetOptions: SHOP_OPTIONS }, createRenderContext(session));
}

describe("directives with extended expressions", () => {
  it("evaluates each, then with, then if, so the guard sees the with locals", () => {
    const source = `<?xml version="1.0"?>
<ex:Row ${NAMESPACES}>
  <baseType>mbcore:Block</baseType>
  <is>A row</is>
  <properties>
    <count type="type:Integer"><value>4</value></count>
  </properties>
  <aggregations>
    <_parts override="true">
      <composition>
        <mbcore:NativeBlock bml:each="i : \${ count }" bml:with="x=\${ i * 2 }" bml:if="\${ x % 4 == 0 }" bml:id="brick" />
      </composition>
    </_parts>
  </aggregations>
</ex:Row>`;
    const result = render(source, "com/example/bml/examples/Row.bml");
    expect(result.diagnostics ?? []).toEqual([]);
    const content = result.files[0]?.content ?? "";
    expect(content).toContain(`        for (i = [0 : count - 1]) {
            x = (i * 2);
            if (((x % 4) == 0)) {
                gen_part_brick = "brick";`);
  });

  it("renders the Connector example with ternary colors and concatenated connectors", () => {
    const source = `<?xml version="1.0"?>
<ex:Connector ${NAMESPACES}>
  <baseType>mbcore:Block</baseType>
  <is>A connector grid</is>
  <properties>
    <columns type="type:Integer"><value>5</value></columns>
    <rows type="type:Integer"><value>4</value></rows>
    <colorA type="type:Color"><value>#55AB68</value></colorA>
    <colorB type="type:Color"><value>#303D4E</value></colorB>
  </properties>
  <aggregations>
    <_parts override="true">
      <composition>
        <mbcore:NativeBlock bml:each="i : \${ columns * rows }" bml:with="x=\${ #math.floor(i / rows) },y=\${ i - #math.floor(i / rows) * rows }" bml:id="brick"
          baseColor="\${ (x + y) % 2 == 0 ? colorA : colorB }"
          connectors="\${ #lists.concat(x > 0 ? [{face: XNeg, axis: Z, gender: Female}] : [], x &lt; columns - 1 ? [{face: XPos, axis: Z, gender: Male}] : [], y > 0 ? [{face: YNeg, axis: Z, gender: Female}] : [], y &lt; rows - 1 ? [{face: YPos, axis: Z, gender: Male}] : []) }" />
      </composition>
    </_parts>
  </aggregations>
</ex:Connector>`;
    const result = render(source, "com/example/bml/examples/Connector.bml");
    expect(result.diagnostics ?? []).toEqual([]);
    const content = result.files[0]?.content ?? "";
    expect(content).toContain(" * Generated by: machineblocks-scad-render-target (" + RENDER_TARGET_VERSION + ")");
    expect(content).toContain('["baseColor", ((((x + y) % 2) == 0) ? colorA : colorB)]');
    expect(content).toContain(
      '["connectors", concat(((x > 0) ? [["x-", "z", "female"]] : []), ((x < (columns - 1)) ? [["x+", "z", "male"]] : []), ((y > 0) ? [["y-", "z", "female"]] : []), ((y < (rows - 1)) ? [["y+", "z", "male"]] : []))]',
    );
  });
});

describe("Boolean constants in unions", () => {
  it("writes false, not the string, into Boolean.False | mbt:Connector[]", () => {
    const types_ = registry();
    const connectors = nativeProperty(types_, "connectors");
    const options = { registry: types_, typeFqn: connectors.typeFqn || undefined, type: connectors.type };
    expect(serializeLiteral({ kind: "literal", value: "false" }, options)).toBe("false");
    expect(serializeLiteral({ kind: "literal", value: false }, options)).toBe("false");
    expect(serializeLiteral({ kind: "literal", value: "true" }, options)).toBeUndefined();
    expect(serializeLiteral({ kind: "literal", value: "MB", typeFqn: "org.blockml.bml.type.Boolean.False" })).toBe('"MB"');
  });
});
