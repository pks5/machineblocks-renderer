import { describe, expect, it } from "vitest";
import type { CompiledFile, CompiledOutput, EngineHostContext } from "@machineblocks/geometry-engine";
import type { BindingPlan } from "@machineblocks/scad-render-target/customizer";
import type { OpenScadPayload } from "../src/engine.js";
import { generatedDefinition } from "../src/host/collect.js";
import { customizationOf } from "../src/host/customization.js";
import { host } from "../src/host/index.js";
import { parameterSetNames } from "../src/host/presets.js";

const ROOT = "/ws/project";
const OUT = `${ROOT}/scad/com/acme/examples`;
const BRICK_SCAD = `${OUT}/Brick.scad`;
const BRICK_JSON = `${OUT}/Brick.json`;
const LIB = `${ROOT}/node_modules/@machineblocks/scad-library/lib/block.scad`;
const BRICK_SOURCE = "use <../../../../node_modules/@machineblocks/scad-library/lib/block.scad>;\nbrick();\n";
const PRESET_JSON = JSON.stringify({
  fileFormatVersion: "1",
  parameterSets: { "Brick 1x1": { size: "[1, 1, 3]" }, "Brick 2x2": { size: "[2, 2, 3]" } },
});

function file(absolutePath: string, rootFile = false): CompiledFile {
  return { path: absolutePath.slice(ROOT.length + 1), absolutePath, rootFile };
}

function output(files: CompiledFile[], extra: Partial<CompiledOutput> = {}): CompiledOutput {
  return { target: "machineblocks-v3-scad", rootDir: ROOT, outDir: `${ROOT}/scad`, files, ...extra };
}

function context(
  contents: Record<string, string>,
  compile: (fqn: string, files: Map<string, string>) => CompiledOutput = () => output([]),
) {
  const files = new Map(Object.entries(contents));
  const compiled: string[] = [];
  const value: EngineHostContext = {
    readFile: async (path) => files.get(path),
    compileDefinition: async (fqn) => {
      compiled.push(fqn);
      return compile(fqn, files);
    },
  };
  return { context: value, compiled };
}

const plan: BindingPlan = {
  version: 1,
  block: "com.acme.examples.Brick",
  path: "leaf",
  properties: [
    { name: "size", status: "bound", declaredBy: "x", value: { x: 2 }, feeds: ["size"] },
    { name: "offset", status: "notEmitted", declaredBy: "x", reason: "Inherited." },
    { name: "height", status: "derived", declaredBy: "x", expression: "size.z * 3" },
    { name: "odd", status: "unsupported", declaredBy: "x" },
  ],
  variables: [],
  config: {
    configSet: "com.acme.DefaultConfigSet",
    profiles: [{ id: "fine", name: "Fine" }, { id: "draft" }],
    defaultProfile: "fine",
    variable: "configProfile",
  },
} as BindingPlan;

describe("prepareModel", () => {
  it("collects the compiled entry with the files it uses", async () => {
    const { context: ctx } = context({ [BRICK_SCAD]: BRICK_SOURCE, [LIB]: "module brick() {}\n" });
    const prepared = await host.prepareModel(output([file(BRICK_SCAD), file(`${BRICK_SCAD}.map`)]), ctx);
    const { collected, bindingPlan } = prepared.payload as OpenScadPayload;
    expect(collected.source).toContain("brick();");
    expect(collected.files.map((f) => f.content)).toEqual(["module brick() {}\n"]);
    expect(Object.values(collected.realPaths)).toContain(LIB);
    expect(bindingPlan).toBeUndefined();
    expect(prepared.customization).toBeUndefined();
    expect(prepared.warnings).toEqual([]);
  });

  it("fails without a compiled .scad entry or its contents", async () => {
    await expect(host.prepareModel(output([]), context({}).context)).rejects.toThrow(
      "The compile produced no .scad file.",
    );
    await expect(host.prepareModel(output([file(BRICK_SCAD)]), context({}).context)).rejects.toThrow(
      "The compiled file Brick.scad is not available.",
    );
  });

  it("fails when used files are missing", async () => {
    const { context: ctx } = context({ [BRICK_SCAD]: BRICK_SOURCE });
    await expect(host.prepareModel(output([file(BRICK_SCAD)]), ctx)).rejects.toThrow(
      "Brick.scad uses files that do not exist: ../../../../node_modules/@machineblocks/scad-library/lib/block.scad (Brick.scad:1).",
    );
  });

  it("fails when the file limit is exceeded", async () => {
    const source = Array.from({ length: 1001 }, (_, i) => `use <f${i}.scad>;`).join("\n");
    const contents: Record<string, string> = { [BRICK_SCAD]: source };
    for (let i = 0; i < 1001; i++) contents[`${OUT}/f${i}.scad`] = "";
    await expect(host.prepareModel(output([file(BRICK_SCAD)]), context(contents).context)).rejects.toThrow(
      /Brick\.scad uses more than 1000 files; collection stopped at f\d+\.scad/,
    );
  });

  it("compiles generated files the entry imports from the output directory", async () => {
    const CONFIG = `${ROOT}/scad/com/acme/DefaultConfigSet.scad`;
    const PART = `${OUT}/Stud.scad`;
    const source = "use <../DefaultConfigSet.scad>;\nuse <Stud.scad>;\nuse <./Stud.scad>;\nbrick();\n";
    const { context: ctx, compiled } = context({ [BRICK_SCAD]: source }, (fqn, files) => {
      const path = fqn === "com.acme.DefaultConfigSet" ? CONFIG : PART;
      files.set(path, fqn === "com.acme.DefaultConfigSet" ? "function config() = 1;\n" : "use <../DefaultConfigSet.scad>;\n");
      return output([file(path)]);
    });
    const prepared = await host.prepareModel(output([file(BRICK_SCAD)]), ctx);
    expect(compiled).toEqual(["com.acme.DefaultConfigSet", "com.acme.examples.Stud"]);
    expect(Object.values((prepared.payload as OpenScadPayload).collected.realPaths)).toEqual(
      expect.arrayContaining([CONFIG, PART]),
    );
  });

  it("reports an import that compiling its definition does not produce", async () => {
    const { context: ctx, compiled } = context({ [BRICK_SCAD]: "use <Gone.scad>;\n" });
    await expect(host.prepareModel(output([file(BRICK_SCAD)]), ctx)).rejects.toThrow(
      "Brick.scad uses files that do not exist: Gone.scad (Brick.scad:1).",
    );
    expect(compiled).toEqual(["com.acme.examples.Gone"]);
  });

  it("fails with the error of an imported definition's compile", async () => {
    const { context: ctx } = context({ [BRICK_SCAD]: "use <../DefaultConfigSet.scad>;\n" }, () => {
      throw new Error("Compiling com.acme.DefaultConfigSet failed: MB_CONFIG_SET_MISSING");
    });
    await expect(host.prepareModel(output([file(BRICK_SCAD)]), ctx)).rejects.toThrow("MB_CONFIG_SET_MISSING");
  });

  it("does not compile imports without an output directory", async () => {
    const { context: ctx, compiled } = context({ [BRICK_SCAD]: "use <Gone.scad>;\n" });
    await expect(host.prepareModel(output([file(BRICK_SCAD)], { outDir: undefined as never }), ctx)).rejects.toThrow();
    expect(compiled).toEqual([]);
  });

  it("maps only .scad files under the output directory to definitions", () => {
    const ref = (reference: string) => ({ from: BRICK_SCAD, reference, line: 1, column: 1 });
    expect(generatedDefinition(ref("../DefaultConfigSet.scad"), `${ROOT}/scad`)).toBe("com.acme.DefaultConfigSet");
    expect(generatedDefinition(ref("../../../../lib/block.scad"), `${ROOT}/scad`)).toBeUndefined();
    expect(generatedDefinition(ref("Pattern.svg"), `${ROOT}/scad`)).toBeUndefined();
  });

  it("warns about references it does not follow", async () => {
    const { context: ctx } = context({ [BRICK_SCAD]: "import(str(\"a\", \".svg\"));\n" });
    const prepared = await host.prepareModel(output([file(BRICK_SCAD)]), ctx);
    expect(prepared.warnings).toEqual([
      { severity: "warning", message: expect.stringMatching(/^Not followed: /), file: BRICK_SCAD, line: 1 },
    ]);
  });

  it("passes the entry's binding plan on and derives the customization plan", async () => {
    const entry = file(BRICK_SCAD);
    const { context: ctx } = context({ [BRICK_SCAD]: "brick();\n" });
    const prepared = await host.prepareModel(output([entry], { customizer: { [entry.path]: plan } }), ctx);
    expect((prepared.payload as OpenScadPayload).bindingPlan).toBe(plan);
    expect(prepared.customization).toEqual(customizationOf(plan));
  });
});

describe("customizationOf", () => {
  it("keeps what the customizer needs and drops the variable", () => {
    expect(customizationOf(plan)).toEqual({
      properties: [
        { name: "size", effective: true },
        { name: "offset", effective: false, reason: "Inherited." },
        { name: "height", effective: false, reason: "Derived from size.z * 3." },
        { name: "odd", effective: false, reason: "unsupported" },
      ],
      config: {
        configSet: "com.acme.DefaultConfigSet",
        defaultProfile: "fine",
        profiles: [{ id: "fine", name: "Fine" }, { id: "draft" }],
      },
    });
  });
});

describe("preparePresets", () => {
  const catalog = (files: CompiledFile[]) => output(files);

  it("renders T with the catalog's preset file next to it", async () => {
    const { context: ctx } = context({
      [BRICK_SCAD]: "brick();\n",
      [BRICK_JSON]: PRESET_JSON,
      [`${OUT}/BrickPresets.json`]: "{}",
    });
    const prepared = await host.preparePresets(
      output([file(BRICK_SCAD)]),
      catalog([file(`${OUT}/BrickPresets.json`), file(BRICK_JSON)]),
      ctx,
    );
    expect(prepared.parameterSets).toEqual(["Brick 1x1", "Brick 2x2"]);
    expect((prepared.payload as OpenScadPayload).presetFile).toBe(PRESET_JSON);
    expect(prepared.customization).toBeUndefined();
  });

  it("falls back to the catalog's first .json", async () => {
    const OTHER = `${ROOT}/scad/Other.json`;
    const { context: ctx } = context({ [BRICK_SCAD]: "brick();\n", [OTHER]: PRESET_JSON });
    const prepared = await host.preparePresets(output([file(BRICK_SCAD)]), catalog([file(OTHER)]), ctx);
    expect((prepared.payload as OpenScadPayload).presetFile).toBe(PRESET_JSON);
  });

  it("fails without a preset file or its contents", async () => {
    const { context: ctx } = context({ [BRICK_SCAD]: "brick();\n" });
    await expect(host.preparePresets(output([file(BRICK_SCAD)]), catalog([]), ctx)).rejects.toThrow(
      "The catalog compile produced no preset .json file.",
    );
    await expect(host.preparePresets(output([file(BRICK_SCAD)]), catalog([file(BRICK_JSON)]), ctx)).rejects.toThrow(
      "The compiled file Brick.json is not available.",
    );
  });

  it("validates the parameter file", () => {
    expect(() => parameterSetNames("{", "/x/P.json")).toThrow(/^P\.json is not valid JSON/);
    expect(() => parameterSetNames("{}", "/x/P.json")).toThrow("P.json has no parameterSets.");
    expect(() => parameterSetNames('{"parameterSets":[]}', "/x/P.json")).toThrow("P.json has no parameterSets.");
    expect(() => parameterSetNames('{"parameterSets":{}}', "/x/P.json")).toThrow("P.json defines no parameter sets.");
  });
});
