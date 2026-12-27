import { describe, expect, it } from "vitest";
import { parse } from "@blockml/parser";
import { TypeRegistry } from "@blockml/framework";
import { buildRenderSession, createRenderContext } from "@blockml/compiler";
import type { BomDocument } from "@blockml/bom";
import { BlockRenderEngine } from "@blockml/block-render-engine";
import { MachineBlocksScadRenderTarget } from "@machineblocks/scad-render-target";
import { SHOP_OPTIONS, shopDocument, OUT, at } from "./shop-fixture.js";

function document(source: string, filePath: string): BomDocument {
  const parsed = parse(source, { filePath: at(filePath) });
  if (!parsed.document) {
    throw new Error(parsed.diagnostics.map((diagnostic) => diagnostic.message).join("\n"));
  }
  return parsed.document;
}

function render(source: string, filePath: string, extras: BomDocument[] = []) {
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
  return target.render({ scope: { kind: "document" }, targetOptions: SHOP_OPTIONS }, createRenderContext(session));
}

const NATIVE = document(
  `<mbcore:NativeBlock xmlns="http://blockml.org/bml" xmlns:mbcore="com.machineblocks.bml.core" xmlns:mbt="com.machineblocks.bml.type" xmlns:type="org.blockml.bml.type">
  <is>Native</is>
  <properties>
    <size type="mbt:SizeXYZ"><value>{x:1,y:1,z:1}</value></size>
    <studs type="type:Boolean"><value>true</value></studs>
    <alignChildren type="type:Text"><value>start</value></alignChildren>
    <text type="type:Text"><value></value></text>
    <studDiameterAdjustment type="type:Decimal"><value>0</value></studDiameterAdjustment>
    <baseWallThickness type="type:Decimal"><value>0</value></baseWallThickness>
  </properties>
</mbcore:NativeBlock>`,
  "com/machineblocks/bml/core/NativeBlock.bml",
);

const NAMESPACES = `xmlns="http://blockml.org/bml"
  xmlns:bml="org.blockml.bml.annotation.BmlAnnotation"
  xmlns:core="org.blockml.bml.core"
  xmlns:lang="org.blockml.bml.language"
  xmlns:type="org.blockml.bml.type"
  xmlns:mbcore="com.machineblocks.bml.core"
  xmlns:mbt="com.machineblocks.bml.type"
  xmlns:cal="com.example.bml.cal"`;

const SHEET = `<?xml version="1.0"?>
<cal:Sheet ${NAMESPACES}>
  <baseType>mbcore:Block</baseType>
  <is>A calibration sheet</is>
  <properties>
    <alignChildren type="type:Text"><value>ccs</value></alignChildren>
    <size type="mbt:SizeXYZ"><value>\${ {x: #math.max(2 * count + 1, labelSize), y: 4, z: 2} }</value></size>
    <count type="type:Integer"><value>5</value></count>
    <labelSize type="type:Integer"><value>5</value></labelSize>
  </properties>
  <aggregations>
    <_utils>
      <composition>
        <cal:Sheet.Utils bml:bean="utils" bml:scope="context" />
      </composition>
    </_utils>
    <_parts override="true">
      <composition>
        <cal:Sheet.Row bml:id="row_a" offset="{x:0,y:0,z:0}" count="\${ count }" start="0" />
        <cal:Sheet.Row bml:id="row_b" offset="{x:0,y:-3,z:0}" count="\${ count }" start="-0.3" />
      </composition>
    </_parts>
  </aggregations>
  <subBlocks>
    <Utils>
      <baseType>core:Block</baseType>
      <capabilities>
        <formatValue type="org.blockml.bml.capability.Transformation" inputType="type:Float" outputType="type:Text">
          <implementation language="lang:OpenSCAD">
            <![CDATA[
            function formatValue(x) =
                trim(str(#math.round_n(x, 1)));

            // trim("0.1") keeps "trim(" in this comment
            function trim(s) = s == "0" ? "zero" : s;
            ]]>
          </implementation>
        </formatValue>
      </capabilities>
    </Utils>
    <Row>
      <baseType>mbcore:Block</baseType>
      <properties>
        <count type="type:Integer"><value>5</value></count>
        <start type="type:Float"><value>0</value></start>
      </properties>
      <aggregations>
        <_parts override="true">
          <composition>
            <mbcore:NativeBlock bml:each="i : \${ count }" bml:id="sample" studDiameterAdjustment="\${ #math.round_n(start + i * 0.1, 1) }" text="\${ @utils.formatValue(start + i * 0.1) }" baseWallThickness="0" />
          </composition>
        </_parts>
      </aggregations>
    </Row>
  </subBlocks>
</cal:Sheet>`;

describe("sub-blocks, beans, and derived properties", () => {
  it("writes one module per Sub-Block and calls it for typed children", () => {
    const result = render(SHEET, "com/example/bml/cal/Sheet.bml", [NATIVE]);
    expect(result.diagnostics ?? []).toEqual([]);
    const content = result.files[0]?.content ?? "";
    expect(content).toContain("module mb__com__example__bml__cal__Sheet__Row(config = undef, settings = undef) {");
    expect(content).toContain(`        mb__com__example__bml__cal__Sheet__Row(
            config = config,
            settings = [
                ["id", mb_block_id(gen_blockId, gen_part_row_a)],
                ["render", mb_group_render(gen_renderGroups, gen_group_row_a)],
                ["offset", mb_assembly_offset([0, 0, 0], gen_assembly, gen_renderGroups, gen_group_row_a)],
                ["count", count],
                ["start", 0]
            ]
        );`);
    expect(content).not.toContain("module mb__com__example__bml__cal__Sheet__Utils(");
    expect(content.indexOf("/* Optional Sub Modules */")).toBeLessThan(content.indexOf("module mb__com__example__bml__cal__Sheet__Row("));
  });

  it("writes OpenSCAD capability implementations as prefixed global functions", () => {
    const content = render(SHEET, "com/example/bml/cal/Sheet.bml", [NATIVE]).files[0]?.content ?? "";
    const prefix = "mb__com__example__bml__cal__Sheet__Utils__";
    expect(content).toContain(`["text", ${prefix}formatValue((start + (i * 0.1)))]`);
    expect(content).toContain(`function ${prefix}formatValue(x) =\n    ${prefix}trim(str((round(x * 10) / 10)));`);
    expect(content).toContain('// trim("0.1") keeps "trim(" in this comment');
    expect(content).toContain(`function ${prefix}trim(s) = s == "0" ? "zero" : s;`);
    expect(content.indexOf("/* Optional Global Functions */")).toBeLessThan(content.indexOf(`function ${prefix}formatValue`));
  });

  it("lowers #math.round_n and coerces numeric text on number types", () => {
    const content = render(SHEET, "com/example/bml/cal/Sheet.bml", [NATIVE]).files[0]?.content ?? "";
    expect(content).toContain('["studDiameterAdjustment", (round((start + (i * 0.1)) * 10) / 10)]');
    expect(content).toContain('["baseWallThickness", 0]');
  });

  it("computes derived properties in the module after their dependencies", () => {
    const content = render(SHEET, "com/example/bml/cal/Sheet.bml", [NATIVE]).files[0]?.content ?? "";
    const customizer = content.slice(content.indexOf("/* Customization */"), content.indexOf("/* Main Module Definition */"));
    expect(customizer).not.toContain("size");
    const body = content.slice(content.indexOf("module mb__com__example__bml__cal__Sheet("));
    const sizeLine = "size = mb_param_size(config, settings, [max(((2 * count) + 1), labelSize), 4, 2]);";
    expect(body).toContain(sizeLine);
    expect(body.indexOf(sizeLine)).toBeGreaterThan(body.indexOf('labelSize = mb_param(config, settings, "labelSize", 5);'));
    expect(body.indexOf(sizeLine)).toBeGreaterThan(body.indexOf('count = mb_param(config, settings, "count", 5);'));
  });

  it("passes alignChildren and render to the wrapper", () => {
    const content = render(SHEET, "com/example/bml/cal/Sheet.bml", [NATIVE]).files[0]?.content ?? "";
    expect(content).toContain('alignChildren = mb_param_alignChildren(config, settings, "ccs");');
    expect(content).toContain('            ["alignChildren", alignChildren],\n            ["render", render]');
    expect(content).toContain("    alignChildren = mb_param_alignChildren(config, settings);\n    render = mb_param_render(config, settings);");
  });

  it("imports the root file of a child type defined elsewhere", () => {
    const parts = document(
      `<?xml version="1.0"?>
<cal:Parts ${NAMESPACES}>
  <baseType>core:Block</baseType>
  <is>Parts</is>
  <subBlocks>
    <Tile>
      <baseType>mbcore:Block</baseType>
      <aggregations>
        <_parts override="true">
          <composition>
            <mbcore:NativeBlock bml:id="body" />
          </composition>
        </_parts>
      </aggregations>
    </Tile>
  </subBlocks>
</cal:Parts>`,
      "com/example/bml/cal/Parts.bml",
    );
    const result = render(
      `<?xml version="1.0"?>
<cal:Board ${NAMESPACES}>
  <baseType>mbcore:Block</baseType>
  <is>Board</is>
  <aggregations>
    <_parts override="true">
      <composition>
        <cal:Parts.Tile bml:id="a" />
        <cal:Parts.Tile bml:id="b" offset="{x:2,y:0,z:0}" />
      </composition>
    </_parts>
  </aggregations>
</cal:Board>`,
      "com/example/bml/cal/Board.bml",
      [NATIVE, parts],
    );
    expect(result.diagnostics ?? []).toEqual([]);
    const content = result.files[0]?.content ?? "";
    expect(content.match(/use <Parts\.scad>;/g)).toHaveLength(1);
    expect(content).toContain("mb__com__example__bml__cal__Parts__Tile(");
    expect(content).not.toContain("module mb__com__example__bml__cal__Parts__Tile(");
  });

  it("reports a child type that is not a MachineBlocks Block", () => {
    const result = render(
      `<?xml version="1.0"?>
<cal:Odd ${NAMESPACES}>
  <baseType>mbcore:Block</baseType>
  <is>Odd</is>
  <aggregations>
    <_parts override="true">
      <composition>
        <cal:Odd.Helper bml:id="helper" />
        <mbcore:NativeBlock bml:id="body" />
      </composition>
    </_parts>
  </aggregations>
  <subBlocks>
    <Helper><baseType>core:Block</baseType></Helper>
  </subBlocks>
</cal:Odd>`,
      "com/example/bml/cal/Odd.bml",
      [NATIVE],
    );
    expect(result.files).toEqual([]);
    expect(result.diagnostics?.map((diagnostic) => diagnostic.code)).toEqual(["MB_CHILD_TYPE_UNSUPPORTED"]);
  });

  it("reports a bean that is not bound in the block", () => {
    const result = render(
      `<?xml version="1.0"?>
<cal:Unbound ${NAMESPACES}>
  <baseType>mbcore:Block</baseType>
  <is>Unbound</is>
  <aggregations>
    <_parts override="true">
      <composition>
        <mbcore:NativeBlock bml:id="a" text="\${ @utils.formatValue(1) }" />
        <mbcore:NativeBlock bml:id="b" />
      </composition>
    </_parts>
  </aggregations>
</cal:Unbound>`,
      "com/example/bml/cal/Unbound.bml",
      [NATIVE],
    );
    expect(result.files).toEqual([]);
    expect(result.diagnostics?.map((diagnostic) => diagnostic.code)).toEqual(["BML_FUNCTION_NO_RUNTIME_IMPL"]);
  });

  it("reports derived properties that depend on each other", () => {
    const result = render(
      `<?xml version="1.0"?>
<cal:Loop ${NAMESPACES}>
  <baseType>mbcore:Block</baseType>
  <is>Loop</is>
  <properties>
    <a type="type:Integer"><value>\${ b + 1 }</value></a>
    <b type="type:Integer"><value>\${ a + 1 }</value></b>
  </properties>
  <aggregations>
    <_parts override="true">
      <composition>
        <mbcore:NativeBlock bml:id="x" />
        <mbcore:NativeBlock bml:id="y" />
      </composition>
    </_parts>
  </aggregations>
</cal:Loop>`,
      "com/example/bml/cal/Loop.bml",
      [NATIVE],
    );
    expect(result.files).toEqual([]);
    expect(result.diagnostics?.map((diagnostic) => diagnostic.code)).toEqual(["MB_PROPERTY_CYCLE"]);
  });
});
