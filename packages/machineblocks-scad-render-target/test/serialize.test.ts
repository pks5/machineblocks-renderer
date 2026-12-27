import { describe, expect, it } from "vitest";
import type { LiteralValue, TypeExpression } from "@blockml/bom";
import {
  isIdentifier,
  presetParameterValue,
  serializeLiteral,
  serializeStructProperty,
  serializeTyped,
  structPropertyNames,
} from "../src/serialize.js";

function literal(value: unknown, typeFqn?: string): LiteralValue {
  return { kind: "literal", value, ...(typeFqn ? { typeFqn } : {}) };
}

describe("serialize", () => {
  it("accepts SCAD identifiers and quotes strings", () => {
    expect(isIdentifier("size")).toBe(true);
    expect(isIdentifier("2x")).toBe(false);
    expect(serializeLiteral(literal('say "hi"'))).toBe('"say \\"hi\\""');
    expect(presetParameterValue(literal('say "hi"'))).toBe('say "hi"');
    expect(presetParameterValue(literal(true))).toBe("true");
  });

  it("serializes Auto, lists, and unions", () => {
    expect(serializeLiteral(literal("Auto", "com.machineblocks.bml.type.Auto"))).toBe('"auto"');
    expect(serializeLiteral(literal("auto", "com.machineblocks.bml.type.Auto"))).toBe('"auto"');
    expect(serializeLiteral(literal("maybe", "com.machineblocks.bml.type.Auto"))).toBeUndefined();
    expect(serializeTyped([1, 2], { typeFqn: "org.blockml.bml.type.Integer[]" })).toEqual({
      ok: true,
      scad: "[1, 2]",
    });
    expect(serializeTyped("nope", { typeFqn: "org.blockml.bml.type.Integer[]" }).ok).toBe(false);
    const union: TypeExpression = {
      kind: "union",
      alternatives: [
        { kind: "named", fqn: "org.blockml.bml.type.Boolean" },
        { kind: "named", fqn: "org.blockml.bml.type.Text" },
      ],
    };
    expect(serializeTyped("Hi", { type: union })).toEqual({ ok: true, scad: '"Hi"' });
    expect(serializeTyped({ nope: true }, { type: union }).ok).toBe(false);
  });

  it("serializes SizeXYZ, AxisXYZ, FaceMapXY, and WallGap variants", () => {
    expect(serializeLiteral(literal({ x: 4, y: 2, z: 3 }, "com.machineblocks.bml.type.SizeXYZ"))).toBe("[4, 2, 3]");
    expect(serializeLiteral(literal({ x: 3, y: 3, z: 3 }, "com.machineblocks.bml.type.AxisXYZ"))).toBe("3");
    expect(serializeLiteral(literal({ x: 3, y: 3, z: 4 }, "com.machineblocks.bml.type.AxisXYZ"))).toBe("[3, 4]");
    expect(serializeLiteral(literal({ x: 1, y: 2, z: 3 }, "com.machineblocks.bml.type.AxisXYZ"))).toBe("[1, 2, 3]");
    expect(
      serializeLiteral(
        literal({ xNeg: 0.2, xPos: 0.2, yNeg: 0.2, yPos: 0.2 }, "com.machineblocks.bml.type.FaceMapXY"),
      ),
    ).toBe("0.2");
    expect(
      serializeLiteral(literal({ xNeg: 1, xPos: 1, yNeg: 2, yPos: 2 }, "com.machineblocks.bml.type.FaceMapXY")),
    ).toBe("[1, 2]");
    expect(
      serializeLiteral(literal({ xNeg: 1, xPos: 2, yNeg: 3, yPos: 4 }, "com.machineblocks.bml.type.FaceMapXY")),
    ).toBe("[1, 2, 3, 4]");
    expect(serializeLiteral(literal({ face: "Y" }, "com.machineblocks.bml.type.WallGap"))).toBe('["Y"]');
    expect(serializeLiteral(literal({ face: "Y", pos: 2 }, "com.machineblocks.bml.type.WallGap"))).toBe('["Y", 2]');
    expect(serializeLiteral(literal({ face: "Y", pos: 1, len: 2 }, "com.machineblocks.bml.type.WallGap"))).toBe(
      '["Y", 1, 2]',
    );
    expect(serializeLiteral(literal({ hex: "#EAC645" }, "org.blockml.bml.type.Color"))).toBe('"#EAC645"');
  });

  it("reports missing struct fields and unserializable values", () => {
    expect(serializeLiteral(literal({ x: 1, y: 2 }, "com.machineblocks.bml.type.SizeXYZ"))).toBeUndefined();
    expect(serializeLiteral(literal({ y: 2, z: 3 }, "com.machineblocks.bml.type.AxisXYZ"))).toBeUndefined();
    expect(serializeLiteral(literal({ xNeg: 1 }, "com.machineblocks.bml.type.FaceMapXY"))).toBeUndefined();
    expect(serializeLiteral(literal({}, "com.machineblocks.bml.type.WallGap"))).toBeUndefined();
    expect(serializeTyped(null).ok).toBe(false);
    expect(serializeTyped({ foo: 1 }).ok).toBe(false);
    expect(serializeTyped([null]).ok).toBe(false);
  });

  it("reads declared struct properties when a registry is absent", () => {
    expect(structPropertyNames("com.machineblocks.bml.type.SizeXYZ", undefined as never)).toBeUndefined();
    expect(
      serializeStructProperty({ x: 1 }, "y", "com.machineblocks.bml.type.SizeXYZ", undefined as never),
    ).toEqual({ ok: false, message: "Struct is missing y." });
  });
});
