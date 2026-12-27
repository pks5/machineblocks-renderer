import { describe, expect, it } from "vitest";
import { parse } from "@blockml/parser";
import { TypeRegistry } from "@blockml/framework";
import { buildRenderSession, createRenderContext } from "@blockml/compiler";
import type { BomDocument } from "@blockml/bom";
import { BlockRenderEngine } from "@blockml/block-render-engine";
import { MachineBlocksScadRenderTarget } from "@machineblocks/scad-render-target";
import { SHOP_OPTIONS, shopDocument, OUT, at } from "./shop-fixture.js";

const LIB = SHOP_OPTIONS;

const STUD_TYPE = `<mbt:StudType xmlns="http://blockml.org/bml" xmlns:bml="org.blockml.bml.annotation.BmlAnnotation" xmlns:mbt="com.machineblocks.bml.type">
  <baseType>mbt:MBEnum(org.blockml.bml.type.Text)</baseType>
  <aggregations>
    <values override="true">
      <composition>
        <mbt:StudType bml:id="Solid" value="solid" />
        <mbt:StudType bml:id="Hollow" value="hollow" />
      </composition>
    </values>
  </aggregations>
</mbt:StudType>`;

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
</mbt:HoleType>`;

const FACE_AXIS = `<mbt:FaceAxisXY xmlns="http://blockml.org/bml" xmlns:bml="org.blockml.bml.annotation.BmlAnnotation" xmlns:mbt="com.machineblocks.bml.type">
  <baseType>mbt:MBEnum(org.blockml.bml.type.Text)</baseType>
  <aggregations>
    <values override="true">
      <composition>
        <mbt:FaceAxisXY bml:id="Y" value="y" />
        <mbt:FaceAxisXY bml:id="XNeg" value="x-" />
      </composition>
    </values>
  </aggregations>
</mbt:FaceAxisXY>`;

const DIRECTION = `<mbt:Direction xmlns="http://blockml.org/bml" xmlns:bml="org.blockml.bml.annotation.BmlAnnotation" xmlns:mbt="com.machineblocks.bml.type">
  <baseType>mbt:MBEnum(org.blockml.bml.type.Text)</baseType>
  <aggregations>
    <values override="true">
      <composition>
        <mbt:Direction bml:id="West" value="west" />
        <mbt:Direction bml:id="North" value="north" />
      </composition>
    </values>
  </aggregations>
</mbt:Direction>`;

const AXIS_XY = `<mbt:AxisXY xmlns="http://blockml.org/bml" xmlns:mbt="com.machineblocks.bml.type" xmlns:type="org.blockml.bml.type">
  <baseType>type:StructType</baseType>
  <genericTypes>
    <N baseType="type:ValueType" defaultType="org.blockml.bml.type.Decimal" />
  </genericTypes>
  <properties>
    <x type="N" />
    <y type="N" />
  </properties>
</mbt:AxisXY>`;

const OFFSET_XY = `<mbt:OffsetXY xmlns="http://blockml.org/bml" xmlns:mbt="com.machineblocks.bml.type" xmlns:type="org.blockml.bml.type">
  <baseType>mbt:AxisXY(N)</baseType>
  <genericTypes>
    <N baseType="type:Number" defaultType="org.blockml.bml.type.Decimal" />
  </genericTypes>
</mbt:OffsetXY>`;

const CORNER_MAP = `<mbt:CornerMap xmlns="http://blockml.org/bml" xmlns:mbt="com.machineblocks.bml.type" xmlns:core="org.blockml.bml.core">
  <baseType>core:ValueType</baseType>
  <genericTypes>
    <T baseType="core:ValueType" />
  </genericTypes>
  <properties>
    <sw type="T" />
    <nw type="T" />
    <ne type="T" />
    <se type="T" />
  </properties>
</mbt:CornerMap>`;

const BEVEL_TYPE = `<mbt:Bevel xmlns="http://blockml.org/bml" xmlns:mbt="com.machineblocks.bml.type">
  <baseType>mbt:CornerMap(mbt:OffsetXY)</baseType>
</mbt:Bevel>`;

const BRICK = `<bricks:Brick xmlns="http://blockml.org/bml" xmlns:bricks="com.machineblocks.bml.bricks" xmlns:mbt="com.machineblocks.bml.type">
  <properties>
    <size type="mbt:SizeXYZ"><value>{x:4,y:2,z:3}</value></size>
    <direction type="mbt:Direction"><value>West</value></direction>
  </properties>
</bricks:Brick>`;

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
  return target.render({ scope: { kind: "document" }, targetOptions: LIB }, createRenderContext(session));
}

function leaf(properties: string, childAttributes: string): string {
  return `<?xml version="1.0"?>
<bricks:Plate xmlns="http://blockml.org/bml"
  xmlns:bml="org.blockml.bml.annotation.BmlAnnotation"
  xmlns:bricks="com.machineblocks.bml.bricks"
  xmlns:mbcore="com.machineblocks.bml.core"
  xmlns:type="org.blockml.bml.type"
  xmlns:mbt="com.machineblocks.bml.type">
  <baseType>mbcore:Block</baseType>
  <is>A plate</is>
  <properties>
    ${properties}
  </properties>
  <aggregations>
    <_parts override="true">
      <composition>
        <mbcore:NativeBlock ${childAttributes} />
      </composition>
    </_parts>
  </aggregations>
</bricks:Plate>`;
}

describe("emit gaps", () => {
  const enums = [document(STUD_TYPE, "StudType.bml"), document(FACE_AXIS, "FaceAxisXY.bml")];

  it("emits an enum catalog token and struct literals in the customizer", () => {
    const result = render(
      leaf(
        `<studType type="mbt:StudType"><value>Solid</value></studType>
         <gap type="mbt:WallGap"><value>{face: "Y", pos: 1, len: 2}</value></gap>
         <full type="mbt:WallGap"><value>{face: "Y", len: "full"}</value></full>
         <pad type="mbt:FaceMapXY"><value>{xNeg: 0.2, xPos: 0.2, yNeg: 0.2, yPos: 0.2}</value></pad>
         <hole type="mbt:AxisXYZ"><value>{x: 3, y: 3, z: 4}</value></hole>
         <tint type="type:Color"><value>#EAC645</value></tint>
         <faces type="mbt:FaceMapXYZ"><value>{xNeg: 1, yPos: 2}</value></faces>
         <grid type="mbt:SelectiveGrid"><value>{start: {x: 0, y: 0}, end: {x: 1, y: 2}, value: true}</value></grid>`,
        'studType="${ studType }"',
      ),
      "plate.bml",
      enums,
    );
    expect(result.diagnostics ?? []).toEqual([]);
    const content = result.files[0]?.content ?? "";
    expect(content).toContain('studType = "solid"; // [solid:Solid, hollow:Hollow]');
    expect(content).toContain('gap = ["y", 1, 2];');
    expect(content).toContain('full = ["y"];');
    expect(content).toContain("pad = 0.2;");
    expect(content).toContain("hole = [3, 4];");
    expect(content).toContain('tint = "#EAC645";');
    expect(content).toContain('faces = [["x-", 1], ["y+", 2]];');
    expect(content).toContain("grid = [[0, 0], [1, 2], true];");
  });

  it("adds an enum dropdown for a scalar union arm and leaves an enum axis array alone", () => {
    const result = render(
      leaf(
        `<holeXYZType type="mbt:HoleType | mbt:AxisXYZ(mbt:HoleType)"><value>Pin</value></holeXYZType>
         <perAxis type="mbt:HoleType | mbt:AxisXYZ(mbt:HoleType)"><value>{x:"Pin",y:"Pin",z:"Axle"}</value></perAxis>`,
        'holeXYZType="${ holeXYZType }" perAxis="${ perAxis }"',
      ),
      "plate.bml",
      [document(HOLE_TYPE, "HoleType.bml")],
    );
    expect(result.diagnostics ?? []).toEqual([]);
    const content = result.files[0]?.content ?? "";
    expect(content).toContain('holeXYZType = "pin"; // [axle:Axle, pin:Pin]');
    expect(content).toContain('perAxis = ["Pin", "Axle"];');
    expect(content).not.toMatch(/perAxis = .*; \/\//);
  });

  it("serializes a closed Bevel as corner pairs in declaration order", () => {
    const result = render(
      leaf(
        `<bevel type="mbt:Bevel"><value>{sw:{x:0,y:1},nw:{x:2,y:3},ne:{x:4,y:5},se:{x:6,y:7}}</value></bevel>`,
        'bevel="${ bevel }"',
      ),
      "plate.bml",
      [
        document(AXIS_XY, "AxisXY.bml"),
        document(OFFSET_XY, "OffsetXY.bml"),
        document(CORNER_MAP, "CornerMap.bml"),
        document(BEVEL_TYPE, "Bevel.bml"),
      ],
    );
    expect(result.diagnostics ?? []).toEqual([]);
    expect(result.files[0]?.content ?? "").toContain("bevel = [[0, 1], [2, 3], [4, 5], [6, 7]];");
  });

  it("writes no file when an enum id or a struct cannot be serialized", () => {
    const unknown = render(
      leaf(`<studType type="mbt:StudType"><value>Missing</value></studType>`, 'studType="${ studType }"'),
      "plate.bml",
      enums,
    );
    expect(unknown.files).toEqual([]);
    expect(unknown.diagnostics?.map((diagnostic) => diagnostic.code)).toEqual(["BML_LEAF_VALUE_UNSUPPORTED"]);

    const struct = render(
      leaf(`<mystery type="type:Text"><value>{foo: 1}</value></mystery>`, ""),
      "plate.bml",
    );
    expect(struct.files).toEqual([]);
    expect(struct.diagnostics?.map((diagnostic) => diagnostic.code)).toEqual(["BML_LEAF_VALUE_UNSUPPORTED"]);
  });

  it("lowers property indexes, math calls, and static objects", () => {
    const result = render(
      leaf(
        `<size type="mbt:SizeXYZ"><value>{x: 4, y: 6, z: 3}</value></size>
         <folded type="type:Decimal"><value>\${ #math.min(3, 1) }</value></folded>`,
        'height="${ #math.min(size.y, 2) }" box="${ {x: 1, y: 1, z: 3} }"',
      ),
      "plate.bml",
    );
    expect(result.diagnostics ?? []).toEqual([]);
    const content = result.files[0]?.content ?? "";
    expect(content).toContain("size = [4, 6, 3];");
    expect(content).toContain("folded = 1;");
    expect(content).toContain("box = [1, 1, 3];");
    expect(content).toContain('["height", min(size[1], 2)]');
    expect(content).toContain('["box", box]');
  });

  it("rejects a bean call without a file", () => {
    const result = render(
      leaf(`<label type="type:Text"><value>\${ @bean.label() }</value></label>`, ""),
      "plate.bml",
    );
    expect(result.files).toEqual([]);
    expect(result.diagnostics?.map((diagnostic) => diagnostic.code)).toEqual(["BML_FUNCTION_NO_RUNTIME_IMPL"]);
  });

  it("expands with, each, and if on a working copy", () => {
    const result = render(
      `<?xml version="1.0"?>
<examples:Span xmlns="http://blockml.org/bml"
  xmlns:bml="org.blockml.bml.annotation.BmlAnnotation"
  xmlns:examples="com.machineblocks.bml.examples"
  xmlns:mbcore="com.machineblocks.bml.core"
  xmlns:type="org.blockml.bml.type"
  xmlns:mbt="com.machineblocks.bml.type">
  <baseType>mbcore:Block</baseType>
  <is>Two parts sharing a with binding</is>
  <properties>
    <size type="mbt:SizeXYZ"><value>{x: 4, y: 6, z: 3}</value></size>
    <columns type="type:Integer"><value>2</value></columns>
    <rows type="type:Integer"><value>3</value></rows>
    <studs type="type:Boolean"><value>true</value></studs>
  </properties>
  <aggregations>
    <_parts override="true">
      <composition bml:with="b1SizeY=\${ size.y }">
        <mbcore:NativeBlock bml:id="a" size="\${ {x: size.x, y: b1SizeY, z: size.z} }" />
        <mbcore:NativeBlock bml:id="b" bml:if="\${ studs }" bml:each="i : \${ columns * rows }" bml:with="x=\${ i },y=\${ rows }" />
        <mbcore:NativeBlock bml:id="c" bml:each="item : \${ [1, 2] }" />
      </composition>
    </_parts>
  </aggregations>
</examples:Span>`,
      "span.bml",
    );
    expect(result.diagnostics ?? []).toEqual([]);
    const content = result.files[0]?.content ?? "";
    expect(content).toContain("b1SizeY = size[1];");
    expect(content).toContain('["size", [size[0], b1SizeY, size[2]]]');
    expect(content).toContain("for (i = [0 : (columns * rows) - 1]) {");
    expect(content).toContain("x = i;");
    expect(content).toContain("y = rows;");
    expect(content).toContain("if (studs) {");
    expect(content).toContain("for (item = [1, 2]) {");
  });

  it("keeps an unknown each shape and a directive on a Set deferred", () => {
    const block = render(
      `<?xml version="1.0"?>
<examples:Odd xmlns="http://blockml.org/bml" xmlns:bml="org.blockml.bml.annotation.BmlAnnotation" xmlns:examples="com.machineblocks.bml.examples" xmlns:mbcore="com.machineblocks.bml.core">
  <baseType>mbcore:Block</baseType>
  <aggregations>
    <_parts override="true">
      <composition>
        <mbcore:NativeBlock bml:id="a" bml:each="i, j : \${ 4 }" />
        <mbcore:NativeBlock bml:id="b" />
      </composition>
    </_parts>
  </aggregations>
</examples:Odd>`,
      "odd.bml",
    );
    expect(block.files).toEqual([]);
    expect(block.diagnostics?.map((diagnostic) => diagnostic.code)).toEqual(["BML_DIRECTIVE_DEFERRED"]);

    const set = render(
      `<?xml version="1.0"?>
<sets:Kit xmlns="http://blockml.org/bml" xmlns:bml="org.blockml.bml.annotation.BmlAnnotation" xmlns:sets="com.example.bml.sets" xmlns:mbcore="com.machineblocks.bml.core" xmlns:bricks="com.machineblocks.bml.bricks">
  <baseType>mbcore:Set</baseType>
  <aggregations>
    <_parts override="true">
      <composition>
        <bricks:Brick bml:id="00001" bml:each="i : \${ 2 }" />
      </composition>
    </_parts>
  </aggregations>
</sets:Kit>`,
      "kit.bml",
    );
    expect(set.files).toEqual([]);
    expect(set.diagnostics?.map((diagnostic) => diagnostic.code)).toEqual(["BML_DIRECTIVE_DEFERRED"]);
  });

  it("calls a part module with the type size default and enum direction", () => {
    const result = render(
      `<?xml version="1.0"?>
<sets:Kit xmlns="http://blockml.org/bml"
  xmlns:bml="org.blockml.bml.annotation.BmlAnnotation"
  xmlns:sets="com.example.bml.sets"
  xmlns:mbcore="com.machineblocks.bml.core"
  xmlns:bricks="com.machineblocks.bml.bricks">
  <baseType>mbcore:Set</baseType>
  <aggregations>
    <_parts override="true">
      <composition>
        <bricks:Brick bml:id="00001" direction="West" />
        <bricks:Brick bml:id="00002" />
      </composition>
    </_parts>
  </aggregations>
</sets:Kit>`,
      "kit.bml",
      [document(BRICK, "brick.bml"), document(DIRECTION, "Direction.bml")],
    );
    expect(result.diagnostics ?? []).toEqual([]);
    const content = result.files[0]?.content ?? "";
    expect(content).toContain('["00001", [4, 2, 3], "west", [0, 0, 0]]');
    expect(content).toContain('["00002", [4, 2, 3], "west", [0, 0, 0]]');
    expect(content).toContain('["size", gen_STEPS[gen_i][1]]');
    expect(content).toContain('["direction", gen_STEPS[gen_i][2]]');
    expect(content).toContain(`mb__com__machineblocks__bml__bricks__Brick(
        config = config,
        settings = [
            ["id", gen_blockId],
            ["size", size],
            ["direction", direction],
            ["offset", offset],
            ["baseColor", baseColor],
            ["assembly", assembly]
        ]
    );`);
    expect(content).not.toContain("translate(");
  });

  it("evaluates a constant size expression from the placed type", () => {
    const tower = `<bricks:Tower xmlns="http://blockml.org/bml" xmlns:bricks="com.machineblocks.bml.bricks" xmlns:type="org.blockml.bml.type" xmlns:mbt="com.machineblocks.bml.type">
  <properties>
    <levels type="type:Integer"><value>2</value></levels>
    <size type="mbt:SizeXYZ"><value>\${ {x: 6, y: 6, z: levels * 3 + 1} }</value></size>
  </properties>
</bricks:Tower>`;
    const result = render(
      `<?xml version="1.0"?>
<sets:Kit xmlns="http://blockml.org/bml"
  xmlns:bml="org.blockml.bml.annotation.BmlAnnotation"
  xmlns:sets="com.example.bml.sets"
  xmlns:mbcore="com.machineblocks.bml.core"
  xmlns:bricks="com.machineblocks.bml.bricks">
  <baseType>mbcore:Set</baseType>
  <aggregations>
    <_parts override="true">
      <composition>
        <bricks:Tower bml:id="00001" />
        <bricks:Tower bml:id="00002" levels="3" />
        <bricks:Tower bml:id="00003" size="{x:1,y:1,z:1}" />
      </composition>
    </_parts>
  </aggregations>
</sets:Kit>`,
      "kit.bml",
      [document(tower, "tower.bml")],
    );
    expect(result.diagnostics ?? []).toEqual([]);
    const content = result.files[0]?.content ?? "";
    expect(content).toContain('["00001", [6, 6, 7], "west", [0, 0, 0]]');
    expect(content).toContain('["00002", [6, 6, 10], "west", [0, 0, 0]]');
    expect(content).toContain('["00003", [1, 1, 1], "west", [0, 0, 0]]');
  });

  it("reports a size expression that still depends on a runtime value", () => {
    const open = `<bricks:Open xmlns="http://blockml.org/bml" xmlns:bricks="com.machineblocks.bml.bricks" xmlns:mbt="com.machineblocks.bml.type">
  <properties>
    <size type="mbt:SizeXYZ"><value>\${ {x: width, y: 6, z: 7} }</value></size>
  </properties>
</bricks:Open>`;
    const result = render(
      `<?xml version="1.0"?>
<sets:Kit xmlns="http://blockml.org/bml"
  xmlns:bml="org.blockml.bml.annotation.BmlAnnotation"
  xmlns:sets="com.example.bml.sets"
  xmlns:mbcore="com.machineblocks.bml.core"
  xmlns:bricks="com.machineblocks.bml.bricks">
  <baseType>mbcore:Set</baseType>
  <aggregations>
    <_parts override="true">
      <composition>
        <bricks:Open bml:id="00001" />
      </composition>
    </_parts>
  </aggregations>
</sets:Kit>`,
      "kit.bml",
      [document(open, "open.bml")],
    );
    expect(result.files).toEqual([]);
    expect(result.diagnostics?.map((diagnostic) => diagnostic.code)).toEqual(["BML_SET_PART_INCOMPLETE"]);
  });

  it("resolves an enum member in a dynamic wall-gap list", () => {
    const result = render(
      leaf(
        `<size type="mbt:SizeXYZ"><value>{x: 4, y: 2, z: 3}</value></size>
         <gaps type="mbt:WallGap[]"><value>\${ [{face: Y, len: size.z - 1}, {face: 'Y', pos: 1, len: size.z}] }</value></gaps>`,
        "",
      ),
      "plate.bml",
      enums,
    );
    expect(result.diagnostics ?? []).toEqual([]);
    const content = result.files[0]?.content ?? "";
    expect(content).toContain('gaps = mb_param(config, settings, "gaps", [["y", 0, (size[2] - 1)], ["y", 1, size[2]]]);');
    expect(content).not.toContain('["gaps", gaps]');
  });
});
