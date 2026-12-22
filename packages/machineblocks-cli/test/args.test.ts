import { describe, expect, it } from "vitest";
import { parseArgs } from "../src/args.js";
import { execute } from "../src/execute.js";
import { COMPILE_USAGE, INIT_USAGE, UPDATE_USAGE, USAGE, VALIDATE_USAGE, usageFor } from "../src/help.js";

describe("parseArgs", () => {
  it("treats an empty argv, --help, and help as the root help page", () => {
    expect(parseArgs([])).toEqual({ command: "help" });
    expect(parseArgs(["--help"])).toEqual({ command: "help" });
    expect(parseArgs(["help"])).toEqual({ command: "help" });
  });

  it("parses validate with a file, --all, or neither", () => {
    expect(parseArgs(["validate"])).toEqual({ command: "validate", all: false });
    expect(parseArgs(["validate", "--all"])).toEqual({ command: "validate", all: true });
    expect(parseArgs(["validate", "blocks/Brick.bml"])).toEqual({
      command: "validate",
      all: false,
      file: "blocks/Brick.bml",
    });
  });

  it("rejects validate usage errors", () => {
    expect(parseArgs(["validate", "--help"])).toEqual({ command: "help", topic: "validate" });
    expect(parseArgs(["validate", "--src", "blocks"])).toEqual({
      command: "usage",
      message: "Unknown option: --src",
      topic: "validate",
    });
    expect(parseArgs(["validate", "a.bml", "b.bml"])).toEqual({
      command: "usage",
      message: "validate accepts one file.",
      topic: "validate",
    });
    expect(parseArgs(["validate", "a.bml", "--all"])).toEqual({
      command: "usage",
      message: "Specify either <file> or --all, not both.",
      topic: "validate",
    });
  });

  it("parses compile flags and rejects missing values", () => {
    expect(parseArgs(["compile", "com.example.Brick", "--config-set", "com.example.Shop", "--out", "out"])).toEqual({
      command: "compile",
      selector: "com.example.Brick",
      configSet: "com.example.Shop",
      out: "out",
    });
    expect(parseArgs(["compile", "--help"])).toEqual({ command: "help", topic: "compile" });
    expect(parseArgs(["compile", "Brick", "--config-set"])).toEqual({
      command: "usage",
      message: "--config-set requires a ConfigSet FQN.",
      topic: "compile",
    });
    expect(parseArgs(["compile", "Brick", "Wheel"])).toEqual({
      command: "usage",
      message: "compile accepts one source selector.",
      topic: "compile",
    });
  });

  it("parses init --src and rejects missing values", () => {
    expect(parseArgs(["init", "com.example.bml", "--src", "src", "--no-install"])).toEqual({
      command: "init",
      packageFqn: "com.example.bml",
      srcDir: "src",
      noInstall: true,
    });
    expect(parseArgs(["init", "--help"])).toEqual({ command: "help", topic: "init" });
    expect(parseArgs(["init", "com.example.bml", "--src"])).toEqual({
      command: "usage",
      message: "--src requires a directory.",
      topic: "init",
    });
    expect(parseArgs(["init", "com.example.bml", "--src", "--no-install"])).toEqual({
      command: "usage",
      message: "--src requires a directory.",
      topic: "init",
    });
    expect(parseArgs(["init", "--unknown"])).toEqual({
      command: "usage",
      message: "Unknown option: --unknown",
      topic: "init",
    });
    expect(parseArgs(["init", "a", "b"])).toEqual({
      command: "usage",
      message: "init accepts one package FQN.",
      topic: "init",
    });
    expect(parseArgs(["init"])).toEqual({
      command: "usage",
      message: "init requires a package FQN.",
      topic: "init",
    });
  });

  it("parses update and rejects unknown commands", () => {
    expect(parseArgs(["update"])).toEqual({ command: "update", noInstall: false });
    expect(parseArgs(["update", "--help"])).toEqual({ command: "help", topic: "update" });
    expect(parseArgs(["search", "brick"])).toEqual({
      command: "usage",
      message: "Unknown command: search",
    });
  });
});

describe("usage pages", () => {
  it("returns the short usage for each topic", () => {
    expect(usageFor()).toBe(USAGE);
    expect(usageFor("validate")).toBe(VALIDATE_USAGE);
    expect(usageFor("compile")).toBe(COMPILE_USAGE);
    expect(usageFor("init")).toBe(INIT_USAGE);
    expect(usageFor("update")).toBe(UPDATE_USAGE);
  });

  it("prints usage after a parse error", () => {
    const result = execute(["validate", "a.bml", "--all"], ".");
    expect(result.code).toBe(2);
    expect(result.lines[0]).toBe("Specify either <file> or --all, not both.");
    expect(result.lines.join("\n")).toContain(VALIDATE_USAGE);
  });
});
