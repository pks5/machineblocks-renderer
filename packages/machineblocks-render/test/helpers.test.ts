import { describe, expect, it } from "vitest";
import {
  jsonOutputPath,
  pathForManifestation,
  BLOCK_FQN,
} from "@machineblocks/render";

describe("@machineblocks/render", () => {
  it("maps an FQN to an output path and keeps the Block FQN", () => {
    expect(pathForManifestation("com.acme.bml.bricks.Brick", "scad")).toBe("com/acme/bml/bricks/Brick.scad");
    expect(jsonOutputPath("com.acme.bml.bricks.Brick")).toBe("com/acme/bml/bricks/Brick.json");
    expect(BLOCK_FQN).toBe("com.machineblocks.bml.core.Block");
  });
});
