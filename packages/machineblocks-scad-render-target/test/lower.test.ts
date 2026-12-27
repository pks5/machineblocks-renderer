import { describe, expect, it } from "vitest";
import { asProperty, lowerExpression, lowerMember, propertyTypesOf, type LowerScope } from "../src/lower.js";

const scope: LowerScope = {
  properties: new Map([
    ["size", { typeFqn: "com.machineblocks.bml.type.SizeXYZ" }],
    ["studs", { typeFqn: "org.blockml.bml.type.Boolean" }],
  ]),
  locals: new Set(["i"]),
};

describe("lower", () => {
  it("folds arithmetic, math calls, and static objects", () => {
    expect(lowerExpression("1 + 2 * 3", scope)).toEqual({ ok: true, scad: "7", constant: true });
    expect(lowerExpression("8 - 3", scope)).toEqual({ ok: true, scad: "5", constant: true });
    expect(lowerExpression("8 / 2", scope)).toEqual({ ok: true, scad: "4", constant: true });
    expect(lowerExpression("8 / 0", scope)).toEqual({ ok: true, scad: "(8 / 0)", constant: false });
    expect(lowerExpression("#math.min(3, 1)", scope)).toEqual({ ok: true, scad: "1", constant: true });
    expect(lowerExpression("#math.max(3, 1)", scope)).toEqual({ ok: true, scad: "3", constant: true });
    expect(lowerExpression("#math.floor(1.8)", scope)).toEqual({ ok: true, scad: "1", constant: true });
    expect(lowerExpression("#math.ceil(1.2)", scope)).toEqual({ ok: true, scad: "2", constant: true });
    expect(lowerExpression("#math.round(1.6)", scope)).toEqual({ ok: true, scad: "2", constant: true });
    expect(lowerExpression("#math.abs(-4)", scope)).toEqual({ ok: true, scad: "4", constant: true });
    expect(lowerExpression("{x: 1, y: 2, z: 3}", { ...scope, typeFqn: "com.machineblocks.bml.type.SizeXYZ" })).toEqual({
      ok: true,
      scad: "[1, 2, 3]",
      constant: true,
    });
  });

  it("keeps runtime property indexes and math calls", () => {
    expect(lowerExpression("size.y", scope)).toEqual({ ok: true, scad: "size[1]", constant: false });
    expect(lowerExpression("#this.size.z", scope)).toEqual({ ok: true, scad: "size[2]", constant: false });
    expect(lowerExpression("#math.min(size.y, 2)", scope)).toEqual({
      ok: true,
      scad: "min(size[1], 2)",
      constant: false,
    });
    expect(lowerExpression("studs", scope)).toEqual({ ok: true, scad: "studs", constant: false });
    expect(lowerExpression("i", scope)).toEqual({ ok: true, scad: "i", constant: false });
  });

  it("lowers lists and dynamic objects", () => {
    expect(lowerExpression("[1, size.x]", scope)).toEqual({ ok: true, scad: "[1, size[0]]", constant: false });
    expect(
      lowerExpression("{x: size.x, y: 2, z: 3}", { ...scope, typeFqn: "com.machineblocks.bml.type.SizeXYZ" }),
    ).toEqual({ ok: true, scad: "[size[0], 2, 3]", constant: false });
    expect(
      lowerExpression("{face: 'Y', len: size.z}", {
        ...scope,
        typeFqn: "com.machineblocks.bml.type.WallGap",
      }),
    ).toEqual({ ok: true, scad: '["Y", 0, size[2]]', constant: false });
  });

  it("rejects unsupported expressions and missing runtime functions", () => {
    expect(lowerExpression("@@@", scope).ok).toBe(false);
    expect(lowerExpression("@bean.label()", scope)).toMatchObject({ ok: false, code: "BML_FUNCTION_NO_RUNTIME_IMPL" });
    expect(lowerExpression("#model.size", scope)).toMatchObject({ ok: false, code: "BML_FUNCTION_NO_RUNTIME_IMPL" });
    expect(lowerExpression("#unknown", scope).ok).toBe(false);
    expect(lowerExpression("size.w", scope).ok).toBe(false);
    expect(lowerMember("literal", { foo: 1 }, undefined, scope).ok).toBe(false);
    expect(lowerMember("expression", undefined, "1 + 1", scope)).toEqual({ ok: true, scad: "2", constant: true });
  });

  it("collects property types and recognizes property members", () => {
    const types = propertyTypesOf([
      { kind: "property", name: "size", typeFqn: "com.machineblocks.bml.type.SizeXYZ" },
      { kind: "aggregation", name: "parts" },
    ]);
    expect([...types.keys()]).toEqual(["size"]);
    expect(asProperty({ kind: "property" })).toBe(true);
    expect(asProperty({ kind: "aggregation" })).toBe(false);
  });
});
