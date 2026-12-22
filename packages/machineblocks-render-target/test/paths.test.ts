import { describe, expect, it } from "vitest";
import { dirnamePosix, joinPosix, relativePosix } from "../src/paths.js";
import { readTargetOptions } from "../src/options.js";
import { encodeVlq, sourceMapFor, withSourceMap } from "../src/source-map.js";
import type { BlockDefinition } from "@blockml/bom";

describe("posix paths", () => {
  it("joins relative segments and keeps an absolute right-hand side", () => {
    expect(joinPosix("/project/scad", "com/Brick.scad")).toBe("/project/scad/com/Brick.scad");
    expect(joinPosix("/project/scad/", "/abs/Brick.scad")).toBe("/abs/Brick.scad");
    expect(joinPosix("", "com/Brick.scad")).toBe("com/Brick.scad");
    expect(joinPosix(".", "com/Brick.scad")).toBe("com/Brick.scad");
  });

  it("returns the parent directory of posix paths", () => {
    expect(dirnamePosix("/project/scad/com/Brick.scad")).toBe("/project/scad/com");
    expect(dirnamePosix("com/Brick.scad")).toBe("com");
    expect(dirnamePosix("Brick.scad")).toBe(".");
    expect(dirnamePosix("/Brick.scad")).toBe("/");
  });

  it("normalizes . and .. while walking", () => {
    expect(dirnamePosix("/project/./scad/../out/Brick.scad")).toBe("/project/out");
    expect(dirnamePosix("com/../Brick.scad")).toBe(".");
    expect(dirnamePosix("../Brick.scad")).toBe("..");
    expect(relativePosix("/project/scad/com", "/project/scad/lib/block.scad")).toBe("../lib/block.scad");
    expect(relativePosix("/project/scad", "/project/scad")).toBe(".");
  });
});

describe("target options", () => {
  it("ignores non-objects and empty strings", () => {
    expect(readTargetOptions(null)).toEqual({});
    expect(readTargetOptions("mb")).toEqual({});
    expect(readTargetOptions({ mbLibPath: "", settingsFormat: "pseudo-map", configSet: "" })).toEqual({
      settingsFormat: "pseudo-map",
    });
    expect(readTargetOptions({ mbLibPath: "/mb", configSet: "com.example.Shop" })).toEqual({
      mbLibPath: "/mb",
      configSet: "com.example.Shop",
    });
  });
});

describe("source maps", () => {
  it("encodes signed VLQ values, including negatives and multi-digit payloads", () => {
    expect(encodeVlq(0)).toBe("A");
    expect(encodeVlq(-1)).toBe("D");
    expect(encodeVlq(16)).toBe("gB");
  });

  it("maps every generated line back to the block source", () => {
    const block = {
      type: "com.example.Brick",
      name: "Brick",
      members: [],
      compositions: [],
      source: { file: "blocks/Brick.bml", line: 4, column: 2 },
    } as unknown as BlockDefinition;
    const mapped = withSourceMap(block, { path: "com/example/Brick.scad", content: "module x() {\n}\n" });
    expect(mapped.map((file) => file.path)).toEqual(["com/example/Brick.scad", "com/example/Brick.scad.map"]);
    const map = JSON.parse(mapped[1]?.content ?? "{}") as { sources?: string[]; mappings?: string; file?: string };
    expect(map.file).toBe("Brick.scad");
    expect(map.sources).toEqual(["blocks/Brick.bml"]);
    expect(map.mappings?.split(";")).toHaveLength(2);

    const fallback = JSON.parse(sourceMapFor("one", "Out.scad", { ...block, source: undefined })) as {
      sources?: string[];
    };
    expect(fallback.sources).toEqual(["Out.scad"]);
  });
});
