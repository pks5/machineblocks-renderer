import { describe, expect, it } from "vitest";
import type { BlockDefinition } from "@blockml/bom";
import { TypeRegistry } from "@blockml/framework";
import { compositionChildren, hasDirectives } from "../src/composition.js";
import { selectProcessor, type DispatchTarget } from "@machineblocks/render";
import { plannedOutputPath, presetTarget } from "../src/preset-target.js";
import type { BlockProcessor } from "@blockml/block-render-engine";

describe("composition and dispatch", () => {
  it("falls back to aggregation members when compositions are absent", () => {
    const child = { kind: "blockInstance" as const, instance: { typeFqn: "com.example.Part", memberValues: {} } };
    const block = {
      type: "com.example.Host",
      name: "Host",
      members: [{ kind: "aggregation", name: "parts", composition: { children: [child] } }],
      compositions: [],
    } as unknown as BlockDefinition;
    expect(compositionChildren(block, "parts")).toEqual([child]);
    expect(compositionChildren(block, "profiles")).toEqual([]);
    expect(hasDirectives(block)).toBe(false);
  });

  it("selects a processor from a delegate when the host has none", () => {
    const processor: BlockProcessor = {
      baseType: "com.example.Host",
      process: () => ({ files: [] }),
    };
    const host: DispatchTarget = { processors: [], delegates: [{ processors: [processor], delegates: [] }] };
    const block = { type: "com.example.Host", name: "Host", members: [], compositions: [] } as unknown as BlockDefinition;
    expect(selectProcessor(block, new TypeRegistry(), host)).toBe(processor);
    expect(selectProcessor(block, new TypeRegistry(), { processors: [], delegates: [] })).toBeUndefined();
  });
});

describe("preset targets", () => {
  it("treats BlockPresets itself and a missing T as open", () => {
    const registry = new TypeRegistry();
    const open = {
      type: "com.machineblocks.bml.core.BlockPresets",
      name: "BlockPresets",
      members: [],
      compositions: [],
    } as unknown as BlockDefinition;
    expect(presetTarget(open, registry)).toEqual({ kind: "open" });
    expect(plannedOutputPath(open, registry)).toMatchObject({ ok: false, code: "BML_PRESET_TARGET_OPEN" });

    const missing = {
      type: "com.example.Catalog",
      name: "Catalog",
      baseType: "com.machineblocks.bml.core.BlockPresets",
      members: [],
      compositions: [],
    } as unknown as BlockDefinition;
    expect(presetTarget(missing, registry)).toEqual({ kind: "open" });
  });
});
