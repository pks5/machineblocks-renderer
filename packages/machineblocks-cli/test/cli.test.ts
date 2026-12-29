import { createRequire } from "node:module";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { initProject } from "@blockml/cli";
import { compile, type BindingPlan, type CompileReport, type MachineBlocksCompileReport } from "@machineblocks/cli";
import { encodeDefines, parseScadLiteral, type ScadValue } from "@machineblocks/scad-render-target/customizer";
import { execute } from "../src/execute.js";

vi.mock("node:child_process", async () => {
  const actual = await vi.importActual<typeof import("node:child_process")>("node:child_process");
  const { existsSync, mkdirSync, symlinkSync } = await import("node:fs");
  const { dirname, join } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const installed = join(dirname(fileURLToPath(import.meta.url)), "../../../node_modules/@blockml");
  return {
    ...actual,
    spawnSync: (...args: Parameters<typeof actual.spawnSync>) => {
      const [command, commandArgs, options] = args;
      if (command === "npm" && Array.isArray(commandArgs) && commandArgs[0] === "install") {
        const cwd = options && typeof options === "object" && "cwd" in options && options.cwd ? String(options.cwd) : process.cwd();
        mkdirSync(join(cwd, "node_modules", "@blockml"), { recursive: true });
        for (const name of ["core", "cli"]) {
          const dest = join(cwd, "node_modules", "@blockml", name);
          if (!existsSync(dest)) {
            symlinkSync(join(installed, name), dest);
          }
        }
        const machineblocksCli = join(cwd, "node_modules", "@machineblocks", "cli");
        if (!existsSync(machineblocksCli)) {
          mkdirSync(join(cwd, "node_modules", "@machineblocks"), { recursive: true });
          symlinkSync(join(dirname(fileURLToPath(import.meta.url)), ".."), machineblocksCli);
        }
        return { status: 0, signal: null, pid: 0, output: [], stdout: "", stderr: "" };
      }
      return actual.spawnSync(...args);
    },
  };
});

const require = createRequire(import.meta.url);
const directories: string[] = [];

function linkBlockmlPackages(root: string): void {
  const installed = join(dirname(fileURLToPath(import.meta.url)), "../../../node_modules/@blockml");
  mkdirSync(join(root, "node_modules", "@blockml"), { recursive: true });
  for (const name of ["core", "cli"]) {
    const dest = join(root, "node_modules", "@blockml", name);
    if (!existsSync(dest)) {
      symlinkSync(join(installed, name), dest);
    }
  }
}

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("geometry engine selection", () => {
  const FQN = "com.example.bml.bricks.Brick";

  it("compiles with machineblocks-v3-scad for openscad-wasm, by default and by name", async () => {
    const root = project();
    writeBlock(root, FQN);
    const byDefault = await compile({ rootDir: root, selector: FQN });
    const byName = await compile({ rootDir: root, selector: FQN, engine: "openscad-wasm" });
    expect(byDefault).toMatchObject({ success: true, target: "machineblocks-v3-scad" });
    expect(byName).toEqual(byDefault);
  }, 30_000);

  it("compiles with the target an installed engine names and BlockML discovers", async () => {
    const root = project();
    writeBlock(root, FQN);
    installFakeEngine(root, { outputDir: "json" });

    const flagged = await execute(["compile", FQN, "--engine", "fake"], root);
    expect(flagged.lines.join("\n")).toContain("Compilation succeeded.");
    expect(readFileSync(join(root, "json/Brick.txt"), "utf8")).toBe(FQN);
    expect(existsSync(join(root, "scad"))).toBe(false);

    editPackage(root, (pkg) => (pkg.machineblocks = { engine: "fake" }));
    const configured = await compile({ rootDir: root, selector: FQN });
    expect(configured).toMatchObject({ success: true, target: "fake-target", outDir: join(root, "json") });
    expect(configured.customizer).toBeUndefined();

    const overridden = await compile({ rootDir: root, selector: FQN, engine: "openscad-wasm" });
    expect(overridden).toMatchObject({ success: true, target: "machineblocks-v3-scad" });
  }, 30_000);

  it("keeps parallel compiles with different engines apart", async () => {
    const root = project();
    writeBlock(root, FQN);
    installFakeEngine(root, { outputDir: "json" });
    const engines = ["fake", "openscad-wasm", { id: "fake", compileTarget: "fake-target" }];
    const reports = await Promise.all(engines.map((engine) => compile({ rootDir: root, selector: FQN, engine })));
    expect(reports.map((report) => [report.success, report.target])).toEqual([
      [true, "fake-target"],
      [true, "machineblocks-v3-scad"],
      [true, "fake-target"],
    ]);
  }, 30_000);

  it("reports unknown engines, missing targets, and targets without an output directory", async () => {
    const root = project();
    writeBlock(root, FQN);
    const failure = async (engine?: string | { id: string; compileTarget: string }) => {
      const report = await compile({ rootDir: root, selector: FQN, ...(engine !== undefined ? { engine } : {}) });
      expect(report.success).toBe(false);
      return report.diagnostics.map(({ code, message, source }) => ({ code, message, file: source?.file }));
    };

    expect(await failure("fake")).toEqual([
      {
        code: "BML_CLI_USAGE",
        message:
          "Unknown geometry engine: fake. Known engines: openscad-wasm. An engine package must be a dependency of the project.",
        file: root,
      },
    ]);
    expect(await failure({ id: "occ", compileTarget: "occ-target" })).toMatchObject([
      { code: "BML_CLI_UNKNOWN_TARGET", message: expect.stringContaining("needs compile target occ-target") },
    ]);
    installFakeEngine(root, {});
    expect(await failure("fake")).toMatchObject([
      { code: "BML_CLI_USAGE", message: expect.stringContaining("has no output directory. Set --out") },
    ]);
    editPackage(root, (pkg) => (pkg.machineblocks = { engine: 1 }));
    expect(await failure()).toMatchObject([
      { code: "BML_CLI_USAGE", message: expect.stringContaining("must be the id"), file: join(root, "package.json") },
    ]);
  }, 30_000);
});

describe("machineblocks compile", () => {
  it("mirrors the package hierarchy of a recursive selector under scad", async () => {
    const root = project();
    writeBlock(root, "com.example.bml.bricks.Brick");
    writeBlock(root, "com.example.bml.wheels.Wheel");

    const result = await execute(["compile", "com.example.bml.**"], root);

    expect(result.code).toBe(0);
    expect(existsSync(scad(root, "com/example/bml/bricks/Brick.scad"))).toBe(true);
    expect(existsSync(scad(root, "com/example/bml/wheels/Wheel.scad"))).toBe(true);
    const map = JSON.parse(readFileSync(scad(root, "com/example/bml/bricks/Brick.scad.map"), "utf8")) as {
      version?: number;
    };
    expect(map.version).toBe(3);
  });

  it("assigns a composite size once from the parts list", async () => {
    const root = project();
    writeComposite(root, "com.example.bml.bricks.Stack");

    const result = await execute(["compile", "com.example.bml.bricks.Stack"], root);

    expect(result.code).toBe(0);
    const text = readFileSync(scad(root, "com/example/bml/bricks/Stack.scad"), "utf8");
    expect(text).toContain("size = mb_parts_total_size(gen_parts);");
    expect(text).not.toContain("size = mb_param_size");
    expect(text.match(/^\s*size = .*$/gm)).toEqual(["    size = mb_parts_total_size(gen_parts);"]);
    expect(text.indexOf("size = mb_parts_total_size(gen_parts);")).toBeLessThan(text.indexOf("gen_assembly = mb_assembly"));
  });

  it("uses the first project ConfigSet, then a named set", async () => {
    const root = project();
    writeBlock(root, "com.example.bml.bricks.Brick");
    writeConfigSet(root, "com.example.bml.config.Later", "beta", "Beta");
    writeConfigSet(root, "com.example.bml.config.First", "alpha", "Alpha");

    const chosen = await execute(["compile", "com.example.bml.bricks.Brick"], root);
    expect(chosen.code).toBe(0);
    const first = readFileSync(scad(root, "com/example/bml/bricks/Brick.scad"), "utf8");
    expect(first).toContain('configProfile = "alpha"; // [alpha:Alpha]');
    expect(first).toContain("use <../config/First.scad>;");
    expect(first).toContain("mb__com__example__bml__config__First__func__config(configProfile);");
    expect(first).not.toContain("DefaultConfigSet");

    const named = await execute(["compile", "com.example.bml.bricks.Brick", "--config-set", "com.example.bml.config.Later"], root);
    expect(named.code).toBe(0);
    const later = readFileSync(scad(root, "com/example/bml/bricks/Brick.scad"), "utf8");
    expect(later).toContain('configProfile = "beta"; // [beta:Beta]');
    expect(later).toContain("mb__com__example__bml__config__Later__func__config(configProfile);");
  });

  it("falls back to the first ConfigSet in @machineblocks/core", async () => {
    const root = project();
    writeBlock(root, "com.example.bml.bricks.Brick");

    const result = await execute(["compile", "com.example.bml.bricks.Brick"], root);

    expect(result.code).toBe(0);
    const text = readFileSync(scad(root, "com/example/bml/bricks/Brick.scad"), "utf8");
    expect(text).toContain('configProfile = "default"; // [default:Default, calibration_test:Calibration Test]');
    expect(text).toContain("mb__com__machineblocks__bml__template__config__DefaultConfigSet__func__config(configProfile);");
    expect(text).toContain("use <../../../machineblocks/bml/template/config/DefaultConfigSet.scad>;");
  });

  it("writes the generated files of other packages that the selection uses, and only those", async () => {
    const root = project();
    writeBlock(root, "com.example.bml.bricks.Brick");
    writeBlock(root, "com.example.bml.bricks.Unused");

    const report = await compile({ rootDir: root, selector: "com.example.bml.bricks.Brick", write: true });

    expect(report.success).toBe(true);
    expect(report.files.map((file) => file.path)).toEqual([
      "com/example/bml/bricks/Brick.scad",
      "com/example/bml/bricks/Brick.scad.map",
      "com/machineblocks/bml/template/config/DefaultConfigSet.scad",
      "com/machineblocks/bml/template/config/DefaultConfigSet.scad.map",
    ]);
    expect(existsSync(scad(root, "com/machineblocks/bml/template/config/DefaultConfigSet.scad"))).toBe(true);
    expect(Object.keys(report.customizer ?? {})).toEqual(["com/example/bml/bricks/Brick.scad"]);
  });

  it("uses the installed SCAD library by default", async () => {
    const root = project({ mbLibPath: undefined });
    writeBlock(root, "com.example.bml.bricks.Brick");

    const result = await execute(["compile", "com.example.bml.bricks.Brick"], root);

    expect(result.code).toBe(0);
    const text = readFileSync(scad(root, "com/example/bml/bricks/Brick.scad"), "utf8");
    expect(text).toContain(installedLibrary());
  });

  it("rejects --config-set when the selection is a ConfigSet", async () => {
    const root = project();
    writeConfigSet(root, "com.example.bml.config.First", "alpha", "Alpha");

    const blocked = await execute(
      ["compile", "com.example.bml.config.First", "--config-set", "com.machineblocks.bml.template.config.DefaultConfigSet"],
      root,
    );
    expect(blocked.code).toBe(1);
    expect(blocked.lines.join("\n")).toContain("MB_CONFIG_SET_UNEXPECTED");
    expect(existsSync(scad(root, "com/example/bml/config/First.scad"))).toBe(false);

    const compiled = await execute(["compile", "com.example.bml.config.First"], root);
    expect(compiled.code).toBe(0);
    const text = readFileSync(scad(root, "com/example/bml/config/First.scad"), "utf8");
    expect(text).toContain("mb__com__example__bml__config__First__func__config(profile)");
    expect(text).toContain('["printerLayerHeight", 0.2]');
    expect(text).not.toContain("configProfile");
  });

  it("rejects a --config-set that is not a concrete ConfigSet", async () => {
    const root = project();
    writeBlock(root, "com.example.bml.bricks.Brick");

    const result = await execute(["compile", "com.example.bml.bricks.Brick", "--config-set", "com.machineblocks.bml.core.ConfigSet"], root);

    expect(result.code).toBe(1);
    expect(result.lines.join("\n")).toContain("MB_CONFIG_SET_UNKNOWN");
    expect(existsSync(scad(root, "com/example/bml/bricks/Brick.scad"))).toBe(false);
  });

  it("rejects the removed mapping flags", async () => {
    const root = project();
    writeBlock(root, "com.example.models.Brick");

    for (const flag of ["--source-package", "--target-package"]) {
      const result = await execute(["compile", "com.example.models.Brick", flag, "com.example.scad"], root);
      expect(result.code).toBe(2);
      expect(result.lines[0]).toBe(`Unknown option: ${flag}`);
    }
    expect(existsSync(join(root, "scad"))).toBe(false);
  });

  it("writes a BlockPresets catalog beside the target block and beside the catalog", async () => {
    const root = project();

    const result = await execute(["compile", "com.machineblocks.bml.template.bricks.StandardPresets"], root);

    expect(result.code).toBe(0, result.lines.join("\n"));
    const jsonPath = scad(root, "com/machineblocks/bml/template/bricks/Standard.json");
    expect(existsSync(jsonPath)).toBe(true);
    const catalogJsonPath = scad(root, "com/machineblocks/bml/template/bricks/StandardPresets.json");
    expect(readFileSync(catalogJsonPath, "utf8")).toBe(readFileSync(jsonPath, "utf8"));
    expect(existsSync(scad(root, "com/machineblocks/bml/template/bricks/StandardPresets.scad"))).toBe(false);
    const json = JSON.parse(readFileSync(jsonPath, "utf8")) as {
      fileFormatVersion: string;
      parameterSets: Record<string, Record<string, string>>;
    };
    expect(json.fileFormatVersion).toBe("1");
    expect(json.parameterSets["Brick 2x4"]).toEqual({ size: "[2, 4, 3]" });
    expect(json.parameterSets["Brick 2x4 Blue"]).toEqual({ size: "[2, 4, 3]", baseColor: "#5296D5" });
    expect(json.parameterSets["Brick 1x1 Red MB"]).toEqual({
      size: "[1, 1, 3]",
      baseColor: "#D65745",
      text: "MB",
      textColor: "#EDF0F1",
    });
  });

  it("rejects two BlockPresets catalogs for the same target", async () => {
    const root = project();
    writePresetCatalog(root, "com.machineblocks.bml.template.bricks.ExtraPresets");

    const result = await execute(["compile", "com.machineblocks.bml.template.bricks.**"], root);

    expect(result.code).toBe(1);
    expect(result.lines.join("\n")).toContain("MB_TARGET_COLLISION");
    expect(result.lines.join("\n")).toContain("Standard.json");
    expect(existsSync(scad(root, "com/machineblocks/bml/template/bricks/Standard.json"))).toBe(false);
  });

  it("keeps independent package trees in one selector", async () => {
    const root = project();
    writeBlock(root, "com.alpha.demo.bml.Brick");
    writeBlock(root, "org.beta.demo.bml.Wheel");

    const result = await execute(["compile", "*.*.demo.bml.*"], root);

    expect(result.code).toBe(0);
    expect(existsSync(scad(root, "com/alpha/demo/bml/Brick.scad"))).toBe(true);
    expect(existsSync(scad(root, "org/beta/demo/bml/Wheel.scad"))).toBe(true);
  });

  it("skips documentation and fails when no block remains", async () => {
    const root = project();
    writeBlock(root, "com.example.bml.bricks.Brick");
    writeNotes(root, "com.example.bml.bricks.Notes");

    const compiled = await execute(["compile", "com.example.bml.**"], root);
    expect(compiled.code).toBe(0);
    expect(existsSync(scad(root, "com/example/bml/bricks/Brick.scad"))).toBe(true);
    expect(existsSync(scad(root, "com/example/bml/bricks/Notes.scad"))).toBe(false);

    const notesOnly = project();
    writeNotes(notesOnly, "com.example.bml.bricks.Notes");
    const empty = await execute(["compile", "com.example.bml.**"], notesOnly);
    expect(empty.code).toBe(1);
    expect(empty.lines.join("\n")).toContain("MB_SELECTOR_EMPTY");
  });

  it("compiles packages with any number of bml segments under their FQN path", async () => {
    const root = project();
    writeBlock(root, "net.example.plain.Brick");
    writeBlock(root, "net.bml.example.bml.Brick");

    const result = await execute(["compile", "net.**"], root);

    expect(result.code).toBe(0);
    const plain = readFileSync(scad(root, "net/example/plain/Brick.scad"), "utf8");
    expect(plain).toContain("module mb__net__example__plain__Brick(");
    expect(existsSync(scad(root, "net/bml/example/bml/Brick.scad"))).toBe(true);
    expect(existsSync(join(root, "blocks/net/example/plain/Brick.scad"))).toBe(false);
  });

  it("writes to --out, else to blockml.targets outputDir, and never into the source folder", async () => {
    const configured = project({ target: { outputDir: "generated" } });
    writeBlock(configured, "com.example.bml.Brick");
    const byPackage = await execute(["compile", "com.example.bml.Brick"], configured);
    expect(byPackage.code).toBe(0);
    expect(byPackage.lines.at(-1)).toBe("Compilation succeeded. Wrote 4 file(s) to generated/");
    expect(existsSync(join(configured, "generated/com/example/bml/Brick.scad"))).toBe(true);
    expect(existsSync(join(configured, "generated/com/example/bml/Brick.scad.map"))).toBe(true);

    const byFlag = await execute(["compile", "com.example.bml.Brick", "--out", "dist/scad"], configured);
    expect(byFlag.code).toBe(0);
    expect(existsSync(join(configured, "dist/scad/com/example/bml/Brick.scad"))).toBe(true);
    expect(existsSync(join(configured, "scad"))).toBe(false);
    expect(existsSync(join(configured, "blocks/com/example/bml/Brick.scad"))).toBe(false);

    const missing = await execute(["compile", "com.example.bml.Brick", "--out"], configured);
    expect(missing.code).toBe(2);
    expect(missing.lines[0]).toBe("--out requires a directory.");
  }, 30_000);

  it("resolves a relative mbLibPath from package.json against the project root", async () => {
    const root = project({ mbLibPath: "vendor/mb" });
    writeBlock(root, "com.example.bml.Brick");

    const result = await execute(["compile", "com.example.bml.Brick"], root);

    expect(result.code).toBe(0);
    expect(readFileSync(scad(root, "com/example/bml/Brick.scad"), "utf8")).toContain(
      "use <../../../../vendor/mb/lib/block.scad>;",
    );
  });

  it("ignores blockml.config.json", async () => {
    const root = project();
    writeFileSync(join(root, "blockml.config.json"), JSON.stringify({ srcDir: "elsewhere", outDir: "nope" }));
    writeBlock(root, "com.example.bml.Brick");

    const result = await execute(["compile", "com.example.bml.Brick"], root);

    expect(result.code).toBe(0);
    expect(existsSync(scad(root, "com/example/bml/Brick.scad"))).toBe(true);
    expect(existsSync(join(root, "nope"))).toBe(false);
  });

  it("exits 1 when the project registry cannot be bootstrapped", async () => {
    const root = project();
    writeFileSync(join(root, "blocks/Broken.bml"), "<not-xml");
    const result = await execute(["compile", "com.example.bml.Brick"], root);
    expect(result.code).toBe(1);
    expect(result.lines.join("\n").length).toBeGreaterThan(0);
  });

  it("exits 2 when compile runs outside a BlockML project", async () => {
    const root = emptyDir();
    const result = await execute(["compile", "com.example.bml.Brick"], root);
    expect(result.code).toBe(2);
    expect(result.lines[0]?.length).toBeGreaterThan(0);
  });

  it("rejects a selector scanTypes cannot parse", async () => {
    const root = project();
    writeBlock(root, "com.example.bml.Brick");
    const result = await execute(["compile", "***"], root);
    expect(result.code).toBe(2);
    expect(existsSync(join(root, "scad"))).toBe(false);
  });

  it("validates a project without registering a write", async () => {
    const root = project();
    writeBlock(root, "com.example.bml.Brick");

    const result = await execute(["validate"], root);

    expect(result.code).toBe(0);
    expect(existsSync(scad(root, "com/example/bml/Brick.scad"))).toBe(false);
  });
});

describe("compile API and --json", () => {
  it("plans several documents of a selector without writing, then writes them", async () => {
    const root = project();
    writeBlock(root, "com.example.bml.bricks.Brick");
    writeBlock(root, "com.example.bml.wheels.Wheel");

    const planned = await compile({ rootDir: root, selector: "com.example.bml.**" });
    expect(planned).toMatchObject({ success: true, target: "machineblocks-v3-scad", written: false });
    expect(planned.outDir).toBe(join(root, "scad"));
    expect(planned.files.map((file) => file.path)).toEqual([
      "com/example/bml/bricks/Brick.scad",
      "com/example/bml/bricks/Brick.scad.map",
      "com/example/bml/wheels/Wheel.scad",
      "com/example/bml/wheels/Wheel.scad.map",
      "com/machineblocks/bml/template/config/DefaultConfigSet.scad",
      "com/machineblocks/bml/template/config/DefaultConfigSet.scad.map",
    ]);
    expect(planned.files.every((file) => typeof file.content === "string" && file.content.length > 0)).toBe(true);
    expect(planned.files[0]?.absolutePath).toBe(scad(root, "com/example/bml/bricks/Brick.scad"));
    expect(existsSync(join(root, "scad"))).toBe(false);

    const written = await compile({ rootDir: root, selector: "com.example.bml.**", write: true });
    expect(written).toMatchObject({ success: true, written: true });
    expect(written.files.map((file) => file.absolutePath)).toEqual(planned.files.map((file) => file.absolutePath));
    expect(written.files.some((file) => "content" in file)).toBe(false);
    expect(readFileSync(scad(root, "com/example/bml/bricks/Brick.scad"), "utf8")).toBe(planned.files[0]?.content);
  }, 30_000);

  it("compiles one file by path and rejects files that are not render blocks", async () => {
    const root = project();
    writeBlock(root, "com.example.bml.bricks.Brick");
    writeBlock(root, "com.example.bml.bricks.Other");
    writeNotes(root, "com.example.bml.bricks.Notes");

    const byFile = await compile({ rootDir: root, file: "blocks/com/example/bml/bricks/Brick.bml", write: true });
    expect(byFile.success).toBe(true);
    expect(byFile.files.map((file) => file.path)).toEqual([
      "com/example/bml/bricks/Brick.scad",
      "com/example/bml/bricks/Brick.scad.map",
      "com/machineblocks/bml/template/config/DefaultConfigSet.scad",
      "com/machineblocks/bml/template/config/DefaultConfigSet.scad.map",
    ]);
    expect(existsSync(scad(root, "com/example/bml/bricks/Other.scad"))).toBe(false);

    const absolute = await compile({ rootDir: root, file: join(root, "blocks/com/example/bml/bricks/Other.bml") });
    expect(absolute.files[0]?.path).toBe("com/example/bml/bricks/Other.scad");

    const notesFile = join(root, "blocks/com/example/bml/bricks/Notes.bml");
    const notes = await compile({ rootDir: root, file: notesFile });
    expect(notes.success).toBe(false);
    expect(notes.diagnostics).toEqual([
      expect.objectContaining({ code: "MB_SELECTOR_EMPTY", origin: "target", source: { file: notesFile, line: 1, column: 1 } }),
    ]);

    const missing = await compile({ rootDir: root, file: "blocks/Missing.bml" });
    expect(missing.diagnostics).toEqual([
      expect.objectContaining({ code: "BML_CLI_FILE_NOT_FOUND", origin: "cli", source: expect.objectContaining({ file: join(root, "blocks/Missing.bml") }) }),
    ]);

    const cli = await execute(["compile", "blocks/com/example/bml/bricks/Other.bml", "--out", "by-file"], root);
    expect(cli.code).toBe(0);
    expect(existsSync(join(root, "by-file/com/example/bml/bricks/Other.scad"))).toBe(true);
  }, 30_000);

  it("reports a usage diagnostic for none or both of selector and file", async () => {
    const root = project();
    for (const options of [{ rootDir: root }, { rootDir: root, selector: "a.B", file: "a/B.bml" }]) {
      const report = await compile(options);
      expect(report.success).toBe(false);
      expect(report.diagnostics).toEqual([
        expect.objectContaining({ code: "BML_CLI_USAGE", origin: "cli", source: { file: root, line: 1, column: 1 } }),
      ]);
    }
  });

  it("reports a collision on both source files and writes nothing", async () => {
    const root = project();
    writePresetCatalog(root, "com.machineblocks.bml.template.bricks.ExtraPresets");

    const report = await compile({ rootDir: root, selector: "com.machineblocks.bml.template.bricks.**", write: true });

    expect(report).toMatchObject({ success: false, written: false, files: [] });
    const collisions = report.diagnostics.filter((diagnostic) => diagnostic.code === "MB_TARGET_COLLISION");
    expect(collisions.map((diagnostic) => diagnostic.origin)).toEqual(["target", "target"]);
    expect(collisions.map((diagnostic) => diagnostic.source.file.split("/").at(-1)).sort()).toEqual([
      "ExtraPresets.bml",
      "StandardPresets.bml",
    ]);
    expect(collisions[0]?.message).toContain("Standard.json");
    expect(existsSync(join(root, "scad"))).toBe(false);
  });

  it("reports an empty selector and --config-set on a ConfigSet as target diagnostics", async () => {
    const root = project();
    writeNotes(root, "com.example.bml.Notes");
    writeConfigSet(root, "com.example.bml.config.First", "alpha", "Alpha");

    const empty = await compile({ rootDir: root, selector: "com.example.bml.Notes" });
    expect(empty.diagnostics).toEqual([
      expect.objectContaining({ code: "MB_SELECTOR_EMPTY", origin: "target", source: { file: root, line: 1, column: 1 } }),
    ]);

    const configSet = await compile({
      rootDir: root,
      selector: "com.example.bml.config.First",
      configSet: "com.machineblocks.bml.template.config.DefaultConfigSet",
    });
    expect(configSet.diagnostics).toEqual([
      expect.objectContaining({
        code: "MB_CONFIG_SET_UNEXPECTED",
        origin: "target",
        source: expect.objectContaining({ file: join(root, "blocks/com/example/bml/config/First.bml") }),
      }),
    ]);
  });

  it("plans both preset JSON files with the same content", async () => {
    const root = project();

    const report = await compile({ rootDir: root, selector: "com.machineblocks.bml.template.bricks.StandardPresets" });

    expect(report.success).toBe(true);
    const byPath = new Map(report.files.map((file) => [file.path, file.content]));
    expect([...byPath.keys()]).toEqual([
      "com/machineblocks/bml/template/bricks/Standard.json",
      "com/machineblocks/bml/template/bricks/StandardPresets.json",
    ]);
    expect(byPath.get("com/machineblocks/bml/template/bricks/Standard.json")).toBe(
      byPath.get("com/machineblocks/bml/template/bricks/StandardPresets.json"),
    );
  });

  it("prints exactly one CompileReport with --json on exit 0, 1, and 2", async () => {
    const root = project();
    writeBlock(root, "com.example.bml.Brick");
    writeNotes(root, "com.example.bml.Notes");

    const ok = await execute(["compile", "com.example.bml.Brick", "--json"], root);
    expect(ok.code).toBe(0);
    expect(ok.json).toBe(true);
    expect(ok.lines).toHaveLength(1);
    const report = JSON.parse(ok.lines[0] ?? "") as CompileReport;
    expect(report).toMatchObject({ success: true, written: true, outDir: join(root, "scad") });
    expect(report.files.map((file) => file.absolutePath)).toEqual([
      scad(root, "com/example/bml/Brick.scad"),
      scad(root, "com/example/bml/Brick.scad.map"),
      scad(root, "com/machineblocks/bml/template/config/DefaultConfigSet.scad"),
      scad(root, "com/machineblocks/bml/template/config/DefaultConfigSet.scad.map"),
    ]);
    expect(existsSync(scad(root, "com/example/bml/Brick.scad"))).toBe(true);

    const failed = await execute(["compile", "com.example.bml.Notes", "--json"], root);
    expect(failed.code).toBe(1);
    expect(JSON.parse(failed.lines[0] ?? "")).toMatchObject({ success: false, diagnostics: [{ code: "MB_SELECTOR_EMPTY" }] });

    const broken = emptyDir();
    writeFileSync(join(broken, "package.json"), JSON.stringify({ name: "broken", blockml: { targets: [] } }));
    const unconfigured = await execute(["compile", "com.example.bml.Brick", "--json"], broken);
    expect(unconfigured.code).toBe(2);
    expect(unconfigured.lines).toHaveLength(1);
    expect(JSON.parse(unconfigured.lines[0] ?? "")).toMatchObject({
      success: false,
      diagnostics: [{ code: "BML_CLI_INTERNAL_ERROR", origin: "cli", source: { file: join(broken, "package.json") } }],
    });
  }, 30_000);
});

describe("compile customizer plans", () => {
  it("returns the binding plan of a leaf brick keyed by its file path", async () => {
    const root = project();
    writeExampleBrick(root);

    const report = await compile({ rootDir: root, selector: "com.acme.bml.test.examples.Brick" });

    expect(report.success).toBe(true);
    expect(Object.keys(report.customizer ?? {})).toEqual(["com/acme/bml/test/examples/Brick.scad"]);
    expect(report.files[0]?.path).toBe("com/acme/bml/test/examples/Brick.scad");
    const plan = report.customizer?.["com/acme/bml/test/examples/Brick.scad"];
    expect(plan?.path).toBe("leaf");
    expect(plan?.properties.map((property) => [property.name, property.status])).toEqual([
      ["name", "notEmitted"],
      ["offset", "notEmitted"],
      ["size", "bound"],
      ["baseColor", "bound"],
    ]);
    expect(plan?.variables).toEqual([
      { name: "configProfile", value: "default", source: "config" },
      { name: "baseCutoutType", value: "standard", source: "native" },
      { name: "studs", value: true, source: "native" },
    ]);
    expect(plan ? encodeDefines(plan, { size: { x: 4, y: 2, z: 3 } }) : undefined).toEqual({
      defines: { size: [4, 2, 3] },
      ignored: [],
      errors: [],
    });
    expectInvariant(report.files[0]?.content ?? "", plan);
  }, 30_000);

  it("lists the core DefaultConfigSet profiles and selects one by id", async () => {
    const root = project();
    writeExampleBrick(root);

    const report = await compile({ rootDir: root, selector: "com.acme.bml.test.examples.Brick" });

    const plan = report.customizer?.["com/acme/bml/test/examples/Brick.scad"];
    expect(plan?.config).toEqual({
      configSet: "com.machineblocks.bml.template.config.DefaultConfigSet",
      profiles: [
        { id: "default", name: "Default" },
        { id: "calibration_test", name: "Calibration Test" },
      ],
      defaultProfile: "default",
      variable: "configProfile",
    });
    expect(report.files[0]?.content).toContain(
      'configProfile = "default"; // [default:Default, calibration_test:Calibration Test]',
    );
    if (!plan) {
      return;
    }
    expect(encodeDefines(plan, {}, { configProfile: "calibration_test" }).defines).toEqual({
      configProfile: "calibration_test",
    });
    const unknown = encodeDefines(plan, {}, { configProfile: "coarse" });
    expect(unknown.defines).toEqual({});
    expect(unknown.errors).toEqual([
      {
        source: "config",
        property: "configProfile",
        message:
          "configProfile: com.machineblocks.bml.template.config.DefaultConfigSet has no profile coarse. Expected one of: default, calibration_test.",
      },
    ]);
  }, 30_000);

  it("takes the project ConfigSet, or the configSet option, on the leaf and composite path", async () => {
    const root = project();
    writeExampleBrick(root);
    writeComposite(root, "com.example.bml.bricks.Stack");
    writeConfigSet(root, "com.example.bml.config.First", "alpha", "Alpha");
    writeConfigSet(root, "com.example.bml.config.Later", "beta", "Beta");

    const leafRun = await compile({ rootDir: root, selector: "com.acme.bml.test.examples.Brick" });
    const chosen = await compile({ rootDir: root, selector: "com.example.bml.bricks.Stack" });
    expect(leafRun.success).toBe(true);
    expect(chosen.success).toBe(true);
    const leaf = leafRun.customizer?.["com/acme/bml/test/examples/Brick.scad"];
    const composite = chosen.customizer?.["com/example/bml/bricks/Stack.scad"];
    expect(leaf?.path).toBe("leaf");
    expect(composite?.path).toBe("composite");
    const first = {
      configSet: "com.example.bml.config.First",
      profiles: [{ id: "alpha", name: "Alpha" }],
      defaultProfile: "alpha",
      variable: "configProfile",
    };
    expect(leaf?.config).toEqual(first);
    expect(composite?.config).toEqual(first);
    expect(composite ? encodeDefines(composite, {}, { configProfile: "alpha" }).defines : undefined).toEqual({
      configProfile: "alpha",
    });
    expectInvariant(chosen.files.find((file) => file.path === "com/example/bml/bricks/Stack.scad")?.content ?? "", composite);

    const named = await compile({ rootDir: root, selector: "com.example.bml.bricks.Stack", configSet: "com.example.bml.config.Later" });
    expect(named.customizer?.["com/example/bml/bricks/Stack.scad"]?.config).toEqual({
      configSet: "com.example.bml.config.Later",
      profiles: [{ id: "beta", name: "Beta" }],
      defaultProfile: "beta",
      variable: "configProfile",
    });
  }, 30_000);

  it("plans every projection of the core Standard brick", async () => {
    // The repository registers the render target library, so CustomizerRules apply.
    const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

    const report = await compile({ rootDir: root, selector: "com.machineblocks.bml.template.bricks.Standard" });

    expect(report.success).toBe(true);
    const plan = report.customizer?.["com/machineblocks/bml/template/bricks/Standard.scad"];
    const kinds = new Map(plan?.properties.map((property) => [property.name, property.binding?.kind]));
    expect(kinds.get("size")).toBe("direct");
    expect(kinds.get("bevel")).toBe("typeSplit");
    expect(kinds.get("holeXYZType")).toBe("axisComponents");
    expect(kinds.get("holeXYZShift")).toBe("axisComponents");
    expect(kinds.get("holeXYGridOffsetZ")).toBe("axisVector");
    expect(kinds.get("recessDepth")).toBe("sentinelToggle");
    expect(kinds.get("text")).toBe("sentinelToggle");
    expectInvariant(report.files[0]?.content ?? "", plan);
  }, 30_000);

  it("omits customizer for a failed run and for a selection without block files", async () => {
    const root = project();
    writeNotes(root, "com.example.bml.Notes");
    const failed = await compile({ rootDir: root, selector: "com.example.bml.Notes" });
    expect(failed.success).toBe(false);
    expect("customizer" in failed).toBe(false);

    const presets = await compile({ rootDir: root, selector: "com.machineblocks.bml.template.bricks.StandardPresets" });
    expect(presets.success).toBe(true);
    expect("customizer" in presets).toBe(false);
  }, 30_000);

  it("prints the plans with --json", async () => {
    const root = project();
    writeExampleBrick(root);

    const result = await execute(["compile", "com.acme.bml.test.examples.Brick", "--json"], root);

    expect(result.code).toBe(0);
    const report = JSON.parse(result.lines[0] ?? "") as MachineBlocksCompileReport;
    expect(Object.keys(report.customizer ?? {})).toEqual(["com/acme/bml/test/examples/Brick.scad"]);
  }, 30_000);
});

describe("machineblocks init", () => {
  it("records the MachineBlocks profile and skips install when --no-install is set", async () => {
    const root = emptyDir();

    const result = await execute(["init", "com.example.bml", "--no-install"], root);

    expect(result.code).toBe(0);
    const pkg = readPackage(root);
    expect(pkg.blockml).toEqual({ library: "./blocks/com/example/bml/Library.bml" });
    expect(pkg.dependencies?.["@blockml/core"]).toBeDefined();
    expect(pkg.dependencies?.["@machineblocks/core"]).toBe(coreRange());
    const dependencyNames = Object.keys(pkg.dependencies ?? {});
    expect(dependencyNames.indexOf("@machineblocks/core")).toBe(dependencyNames.indexOf("@blockml/core") + 1);
    expect(pkg.dependencies?.["@machineblocks/scad-library"]).toBe(scadLibraryRange());
    expect(pkg.devDependencies?.["@blockml/cli"]).toBeDefined();
    expect(pkg.devDependencies?.["@machineblocks/cli"]).toBe(cliRange());
    expect(pkg.devDependencies?.["@machineblocks/scad-render-target"]).toBe(renderTargetRange());
    const library = readFileSync(join(root, "blocks/com/example/bml/Library.bml"), "utf8");
    expect(library).toContain("org.blockml.bml");
    expect(library).toContain('xmlns:mb="com.machineblocks.bml"');
    expect(library).toContain("<mb:Library");
    expect(existsSync(join(root, "AGENTS.md"))).toBe(false);
    expect(existsSync(join(root, "node_modules"))).toBe(false);
    expect(readFileSync(join(root, "CLAUDE.md"), "utf8")).toBe("@AGENTS.md\n");
    expect(result.lines.join("\n")).toContain("npx blockml agents-md generate");
  });

  it("creates a project that validates, and repairs a Library.bml of an earlier version", async () => {
    const root = emptyDir();
    expect((await execute(["init", "com.example.bml"], root)).code).toBe(0);
    symlinkSync(
      join(dirname(fileURLToPath(import.meta.url)), "../../machineblocks-core"),
      join(root, "node_modules/@machineblocks/core"),
    );
    const path = join(root, "blocks/com/example/bml/Library.bml");
    const library = readFileSync(path, "utf8");
    expect(library).toContain('<dependencies override="true" type="core:BlockLibrary[]">');
    const fresh = await execute(["validate"], root);
    expect(fresh.lines.join("\n")).toContain(" 0 with errors");
    expect(fresh.code).toBe(0);

    writeFileSync(path, library.replace("core:BlockLibrary[]", "core:BlockLibrary"));
    const broken = await execute(["validate"], root);
    expect(broken.code).toBe(1);
    expect(broken.lines.join("\n")).toContain("BML_CARDINALITY_VIOLATION");

    const again = await execute(["init", "com.example.bml", "--no-install"], root);
    expect(again.lines).toContain("Updated blocks/com/example/bml/Library.bml");
    expect(readFileSync(path, "utf8")).toBe(library);
  }, 30_000);

  it("does not duplicate the profile on a second run", async () => {
    const root = emptyDir();
    expect((await execute(["init", "com.example.bml"], root)).code).toBe(0);
    const library = readFileSync(join(root, "blocks/com/example/bml/Library.bml"), "utf8");
    const configSet = readFileSync(join(root, "blocks/com/example/bml/config/ConfigSet.bml"), "utf8");
    const pkg = readFileSync(join(root, "package.json"), "utf8");

    const again = await execute(["init", "com.example.bml"], root);

    expect(again.code).toBe(0);
    expect(again.lines.join("\n")).toContain("Skipped existing @machineblocks/cli");
    expect(again.lines.join("\n")).toContain("Skipped existing @machineblocks/core");
    expect(again.lines.join("\n")).toContain("Skipped existing @machineblocks/scad-library");
    expect(again.lines.join("\n")).toContain("Skipped existing @machineblocks/scad-render-target");
    expect(again.lines.join("\n")).toContain("Skipped existing com.machineblocks.bml.Library");
    expect(again.lines.join("\n")).toContain("Skipped existing blocks/com/example/bml/config/ConfigSet.bml");
    expect(again.lines.join("\n")).toContain("Skipped existing blocks/com/example/bml/bricks/");
    expect(again.lines.join("\n")).toContain("Skipped existing blocks/com/example/bml/calibration/");
    expect(readFileSync(join(root, "blocks/com/example/bml/Library.bml"), "utf8")).toBe(library);
    expect(readFileSync(join(root, "blocks/com/example/bml/config/ConfigSet.bml"), "utf8")).toBe(configSet);
    expect(readFileSync(join(root, "package.json"), "utf8")).toBe(pkg);
  });

  it("adds the library dependency to a project blockml init already created", async () => {
    const root = emptyDir();
    expect(initProject({ packageFqn: "com.example.bml", rootDir: root, noInstall: true }).code).toBe(0);
    const before = readFileSync(join(root, "blocks/com/example/bml/Library.bml"), "utf8");
    expect(before).not.toContain("com.machineblocks.bml");

    const result = await execute(["init", "com.example.bml"], root);

    expect(result.code).toBe(0);
    const library = readFileSync(join(root, "blocks/com/example/bml/Library.bml"), "utf8");
    expect(library).toContain("org.blockml.bml");
    expect(library).toContain("<mb:Library");
    expect(readPackage(root).devDependencies?.["@machineblocks/cli"]).toBe(cliRange());
    expect(readFileSync(join(root, "blocks/com/example/bml/config/ConfigSet.bml"), "utf8")).toContain(
      "<config:ConfigSet",
    );
    expect(readFileSync(join(root, "blocks/com/example/bml/bricks/Standard.bml"), "utf8")).toContain(
      "com.example.bml.bricks",
    );
    expect(readFileSync(join(root, "blocks/com/example/bml/calibration/Calibrator.bml"), "utf8")).toContain(
      "com.example.bml.calibration",
    );
  });

  it("leaves an existing dependencies entry in place", async () => {
    const root = emptyDir();
    expect(initProject({ packageFqn: "com.example.bml", rootDir: root, noInstall: true }).code).toBe(0);
    const pkg = readPackage(root);
    pkg.dependencies = { ...pkg.dependencies, "@machineblocks/cli": "1.2.3" };
    writeFileSync(join(root, "package.json"), `${JSON.stringify(pkg, null, 2)}\n`);

    const result = await execute(["init", "com.example.bml"], root);

    expect(result.code).toBe(0);
    const after = readPackage(root);
    expect(after.dependencies?.["@machineblocks/cli"]).toBe("1.2.3");
    expect(after.devDependencies?.["@machineblocks/cli"]).toBeUndefined();
  });

  it("leaves an existing @machineblocks/core dependency in place", async () => {
    const root = emptyDir();
    expect(initProject({ packageFqn: "com.example.bml", rootDir: root, noInstall: true }).code).toBe(0);
    const pkg = readPackage(root);
    pkg.dependencies = { ...pkg.dependencies, "@machineblocks/core": "9.9.9" };
    writeFileSync(join(root, "package.json"), `${JSON.stringify(pkg, null, 2)}\n`);

    const result = await execute(["init", "com.example.bml", "--no-install"], root);

    expect(result.code).toBe(0);
    expect(result.lines.join("\n")).toContain("Skipped existing @machineblocks/core");
    expect(readPackage(root).dependencies?.["@machineblocks/core"]).toBe("9.9.9");
  });

  it("copies every core bricks file into a project bricks package", async () => {
    const root = emptyDir();
    const sourceDir = coreTemplateDir("bricks");
    const sourceFiles = listTemplateFiles(sourceDir);

    const result = await execute(["init", "com.acme.mybricks", "--no-install"], root);

    expect(result.code).toBe(0);
    expect(sourceFiles.length).toBeGreaterThan(0);
    expectCopiedTemplatePackage({
      root,
      sourceDir,
      sourceFiles,
      sourcePackage: "com.machineblocks.bml.template.bricks",
      targetDir: "blocks/com/acme/mybricks/bricks",
      targetPackage: "com.acme.mybricks.bricks",
      lines: result.lines,
    });

    const keep = join(root, "blocks/com/acme/mybricks/bricks", sourceFiles[0]!);
    writeFileSync(keep, "keep\n");
    const again = await execute(["init", "com.acme.mybricks", "--no-install"], root);
    expect(again.code).toBe(0);
    expect(again.lines.join("\n")).toContain(`Skipped existing blocks/com/acme/mybricks/bricks/${sourceFiles[0]}`);
    expect(readFileSync(keep, "utf8")).toBe("keep\n");
  });

  it("copies every core calibration template into a project calibration package", async () => {
    const root = emptyDir();
    const sourceDir = coreTemplateDir("calibration");
    const sourceFiles = listTemplateFiles(sourceDir);

    const result = await execute(["init", "com.acme.mybricks", "--no-install"], root);

    expect(result.code).toBe(0);
    expect(sourceFiles.length).toBeGreaterThan(0);
    expectCopiedTemplatePackage({
      root,
      sourceDir,
      sourceFiles,
      sourcePackage: "com.machineblocks.bml.template.calibration",
      targetDir: "blocks/com/acme/mybricks/calibration",
      targetPackage: "com.acme.mybricks.calibration",
      lines: result.lines,
    });
    expect(listTemplateFiles(join(root, "blocks/com/acme/mybricks/calibration"))).toEqual(sourceFiles);
    const bricks = readFileSync(join(root, "blocks/com/acme/mybricks/calibration/CalibrationBricks.bml"), "utf8");
    const calibrator = readFileSync(join(root, "blocks/com/acme/mybricks/calibration/Calibrator.bml"), "utf8");
    expect(bricks).toContain("mbcal:CalibrationBricks");
    expect(bricks).not.toContain("brick1x1");
    expect(calibrator).toContain("mbcal:Calibrator");
    expect(calibrator).not.toContain("samples_stud");

    const keep = join(root, "blocks/com/acme/mybricks/calibration", sourceFiles[0]!);
    writeFileSync(keep, "keep\n");
    const again = await execute(["init", "com.acme.mybricks", "--no-install"], root);
    expect(again.code).toBe(0);
    expect(again.lines.join("\n")).toContain(`Skipped existing blocks/com/acme/mybricks/calibration/${sourceFiles[0]}`);
    expect(readFileSync(keep, "utf8")).toBe("keep\n");
  });

  it("copies the core DefaultConfigSet template as ConfigSet and leaves an existing ConfigSet in place", async () => {
    const root = emptyDir();
    const source = join(coreTemplateDir("config"), "DefaultConfigSet.bml");

    const result = await execute(["init", "com.example.bml", "--no-install"], root);

    expect(result.code).toBe(0);
    const path = join(root, "blocks/com/example/bml/config/ConfigSet.bml");
    const text = readFileSync(path, "utf8");
    const original = readFileSync(source, "utf8");
    expect(text).toBe(
      original.split("com.machineblocks.bml.template.config").join("com.example.bml.config").split("DefaultConfigSet").join("ConfigSet"),
    );
    expect(text).toContain("com.example.bml.config");
    expect(text).toContain("<config:ConfigSet");
    expect(text).not.toContain("com.machineblocks.bml.template.config");
    expect(text).not.toContain("DefaultConfigSet");
    expectOtherCorePackagesStay(original, text, "com.machineblocks.bml.template.config");
    expect(existsSync(join(root, "blocks/com/example/bml/config/DefaultConfigSet.bml"))).toBe(false);
    expect(result.lines.join("\n")).toContain("Created blocks/com/example/bml/config/ConfigSet.bml");

    writeFileSync(path, "keep\n");
    const again = await execute(["init", "com.example.bml", "--no-install"], root);

    expect(again.code).toBe(0);
    expect(again.lines.join("\n")).toContain("Skipped existing blocks/com/example/bml/config/ConfigSet.bml");
    expect(readFileSync(path, "utf8")).toBe("keep\n");
  });

  it("rejects an invalid package FQN", async () => {
    const root = emptyDir();

    const result = await execute(["init", "Library"], root);

    expect(result.code).toBe(2);
    expect(result.lines.join("\n")).toContain("Invalid package FQN");
    expect(existsSync(join(root, "blocks"))).toBe(false);
  });

  it("writes the library under --src", async () => {
    const root = emptyDir();
    const result = await execute(["init", "com.example.bml", "--src", "src", "--no-install"], root);
    expect(result.code).toBe(0);
    expect(existsSync(join(root, "src/com/example/bml/Library.bml"))).toBe(true);
    expect(existsSync(join(root, "src/com/example/bml/config/ConfigSet.bml"))).toBe(true);
    expect(existsSync(join(root, "src/com/example/bml/bricks"))).toBe(true);
    expect(existsSync(join(root, "src/com/example/bml/calibration"))).toBe(true);
    expect(readFileSync(join(root, "src/com/example/bml/config/ConfigSet.bml"), "utf8")).toContain("com.example.bml.config");
    expect(readFileSync(join(root, "src/com/example/bml/bricks/Standard.bml"), "utf8")).toContain("com.example.bml.bricks");
    expect(readFileSync(join(root, "src/com/example/bml/calibration/Calibrator.bml"), "utf8")).toContain(
      "com.example.bml.calibration",
    );
    expect(existsSync(join(root, "blocks"))).toBe(false);
  });

  it("accepts a package FQN without a bml segment and does not warn", async () => {
    const root = emptyDir();

    const result = await execute(["init", "com.example.models"], root);

    expect(result.code).toBe(0);
    expect(result.lines.join("\n")).not.toContain("bml segment");
    expect(readFileSync(join(root, "blocks/com/example/models/Library.bml"), "utf8")).toContain("<mb:Library");
    expect(readFileSync(join(root, "blocks/com/example/models/config/ConfigSet.bml"), "utf8")).toContain(
      "com.example.models.config",
    );
    expect(readFileSync(join(root, "blocks/com/example/models/bricks/Standard.bml"), "utf8")).toContain(
      "com.example.models.bricks",
    );
    expect(readFileSync(join(root, "blocks/com/example/models/calibration/Calibrator.bml"), "utf8")).toContain(
      "com.example.models.calibration",
    );
  });

  it("adds MachineBlocks CLI instructions when it generates AGENTS.md", async () => {
    const root = emptyDir();

    const result = await execute(["init", "com.example.bml"], root);

    expect(result.code).toBe(0);
    const agents = readFileSync(join(root, "AGENTS.md"), "utf8");
    expect(agents).toContain("# BlockML Project Instructions");
    expect(agents).toContain("# Tools");
    expect(agents).toContain("# MachineBlocks CLI");
    expect(agents).toContain("`machineblocks` extends the BlockML CLI; it does not replace it.");
    expect(agents).toContain(
      "Use `machineblocks` for `validate`, `compile`, `init`, and `update`. Use `blockml` for model discovery, inspection, transformations, and other generic operations.",
    );
    expect(agents).toContain("## Validation and Compilation");
    expect(agents).toContain("`npx blockml compile machineblocks-v3-scad <file>` writes the same files for one block.");
    expect(agents).not.toContain("Do not use `blockml compile`");
    expect(agents.indexOf("# MachineBlocks CLI")).toBeGreaterThan(agents.indexOf("# Tools"));
    expect(agents.indexOf("# Rules")).toBeGreaterThan(agents.indexOf("# MachineBlocks CLI"));
    expect(result.lines.join("\n")).toContain("Created AGENTS.md");
    expect(result.lines.join("\n")).not.toContain("agents-md generate");

    const reference = emptyDir();
    linkBlockmlPackages(reference);
    expect(initProject({ packageFqn: "com.example.bml", rootDir: reference }).code).toBe(0);
    const blockmlAgents = readFileSync(join(reference, "AGENTS.md"), "utf8");
    expect(blockmlAgents).not.toContain("# MachineBlocks CLI");
    expect(blockmlAgents).toContain("# Tools");
  });

  it("overwrites AGENTS.md on a BlockML project", async () => {
    const root = emptyDir();
    expect((await execute(["init", "com.example.bml", "--no-install"], root)).code).toBe(0);
    writeFileSync(join(root, "AGENTS.md"), "keep\n");

    const result = await execute(["init", "com.example.bml"], root);

    expect(result.code).toBe(0);
    expect(readFileSync(join(root, "AGENTS.md"), "utf8")).toContain("# BlockML Project Instructions");
    expect(result.lines.join("\n")).toContain("Updated AGENTS.md");
    expect(existsSync(join(root, "AGENTS.md.pre-blockml"))).toBe(false);
  });

  it("renames a foreign AGENTS.md before writing and still runs preflight with --no-install", async () => {
    const root = emptyDir();
    writeFileSync(join(root, "package.json"), `${JSON.stringify({ name: "app" })}\n`);
    writeFileSync(join(root, "AGENTS.md"), "foreign\n");

    const result = await execute(["init", "com.example.bml", "--no-install"], root);

    expect(result.code).toBe(0);
    expect(readFileSync(join(root, "AGENTS.md.pre-blockml"), "utf8")).toBe("foreign\n");
    expect(existsSync(join(root, "AGENTS.md"))).toBe(false);
    expect(result.lines.join("\n")).toContain("Renamed AGENTS.md to AGENTS.md.pre-blockml");
    expect(readPackage(root).devDependencies?.["@machineblocks/cli"]).toBe(cliRange());
    expect(existsSync(join(root, "node_modules"))).toBe(false);
  });

  it("keeps the foreign AGENTS.md and writes a generated one", async () => {
    const root = emptyDir();
    writeFileSync(join(root, "AGENTS.md"), "foreign\n");

    const result = await execute(["init", "com.example.bml"], root);

    expect(result.code).toBe(0);
    expect(readFileSync(join(root, "AGENTS.md.pre-blockml"), "utf8")).toBe("foreign\n");
    expect(readFileSync(join(root, "AGENTS.md"), "utf8")).toContain("# BlockML Project Instructions");
  });

  it("stops before writing when AGENTS.md.pre-blockml already exists", async () => {
    const root = emptyDir();
    writeFileSync(join(root, "package.json"), `${JSON.stringify({ name: "app" })}\n`);
    writeFileSync(join(root, "AGENTS.md"), "foreign\n");
    writeFileSync(join(root, "AGENTS.md.pre-blockml"), "backup\n");

    const result = await execute(["init", "com.example.bml"], root);

    expect(result.code).toBe(2);
    expect(result.lines.join("\n")).toContain("AGENTS.md.pre-blockml already exists.");
    expect(existsSync(join(root, "blocks"))).toBe(false);
    expect(readFileSync(join(root, "AGENTS.md"), "utf8")).toBe("foreign\n");
    expect(readFileSync(join(root, "AGENTS.md.pre-blockml"), "utf8")).toBe("backup\n");
    expect(readPackage(root).blockml).toBeUndefined();
    expect(readPackage(root).devDependencies?.["@machineblocks/cli"]).toBeUndefined();
  });

  it("stops before writing when package.json cannot be parsed", async () => {
    const root = emptyDir();
    writeFileSync(join(root, "package.json"), "{");
    writeFileSync(join(root, "AGENTS.md"), "foreign\n");

    const result = await execute(["init", "com.example.bml"], root);

    expect(result.code).toBe(2);
    expect(result.lines.join("\n")).toContain("Could not parse package.json.");
    expect(existsSync(join(root, "blocks"))).toBe(false);
    expect(readFileSync(join(root, "AGENTS.md"), "utf8")).toBe("foreign\n");
    expect(existsSync(join(root, "AGENTS.md.pre-blockml"))).toBe(false);
  });

  it("shows init help", async () => {
    const root = emptyDir();

    const command = await execute(["init", "--help"], root);
    const general = await execute(["--help"], root);

    expect(command.code).toBe(0);
    expect(command.lines.join("\n")).toContain("machineblocks init <package-fqn> [--src dir] [--no-install]");
    expect(command.lines.join("\n")).toContain("--no-install");
    expect(command.lines.join("\n")).not.toContain("--install");
    expect(general.code).toBe(0);
    expect(general.lines.join("\n")).toContain("machineblocks init <package-fqn> [--src dir] [--no-install]");
  });
});

describe("machineblocks update", () => {
  it("rewrites registry ranges to this host and skips install when --no-install is set", async () => {
    const root = blockmlProject({
      dependencies: { "@blockml/core": "^1.0.0", "@machineblocks/core": "^1.0.0" },
      devDependencies: { "@blockml/cli": "^0.1.0", "@machineblocks/cli": "^0.0.1" },
    });
    mkdirSync(join(root, "blocks"));
    writeFileSync(join(root, "blocks/keep.bml"), "stay\n");
    writeFileSync(join(root, "AGENTS.md"), "stay\n");
    writeFileSync(join(root, "CLAUDE.md"), "stay\n");

    const result = await execute(["update", "--no-install"], root);

    expect(result.code).toBe(0);
    const pkg = readPackage(root);
    expect(pkg.dependencies?.["@blockml/core"]).toBe(blockmlCoreRange());
    expect(pkg.dependencies?.["@machineblocks/core"]).toBe(coreRange());
    expect(pkg.dependencies?.["@machineblocks/scad-library"]).toBe(scadLibraryRange());
    expect(pkg.devDependencies?.["@blockml/cli"]).toBe(blockmlCliRange());
    expect(pkg.devDependencies?.["@machineblocks/cli"]).toBe(cliRange());
    expect(pkg.devDependencies?.["@machineblocks/scad-render-target"]).toBe(renderTargetRange());
    expect(result.lines.join("\n")).toContain(`Updated devDependencies.@machineblocks/cli from ^0.0.1 to ${cliRange()}`);
    expect(result.lines.join("\n")).toContain("Next: npm install");
    expect(existsSync(join(root, "node_modules"))).toBe(false);
    expect(readFileSync(join(root, "blocks/keep.bml"), "utf8")).toBe("stay\n");
    expect(readFileSync(join(root, "AGENTS.md"), "utf8")).toBe("stay\n");
    expect(readFileSync(join(root, "CLAUDE.md"), "utf8")).toBe("stay\n");
  });

  it("adds missing pins in the init fields", async () => {
    const root = blockmlProject({});

    const result = await execute(["update", "--no-install"], root);

    expect(result.code).toBe(0);
    const pkg = readPackage(root);
    expect(pkg.dependencies?.["@blockml/core"]).toBe(blockmlCoreRange());
    expect(pkg.dependencies?.["@machineblocks/core"]).toBe(coreRange());
    expect(pkg.dependencies?.["@machineblocks/scad-library"]).toBe(scadLibraryRange());
    expect(pkg.devDependencies?.["@blockml/cli"]).toBe(blockmlCliRange());
    expect(pkg.devDependencies?.["@machineblocks/cli"]).toBe(cliRange());
    expect(result.lines.join("\n")).toContain(`Added devDependencies.@machineblocks/cli ${cliRange()}`);
    expect(result.lines.join("\n")).toContain(`Added devDependencies.@machineblocks/scad-render-target ${renderTargetRange()}`);
    expect(result.lines.join("\n")).toContain(`Added dependencies.@machineblocks/core ${coreRange()}`);
  });

  it("updates a pin that already lives in another dependency field", async () => {
    const root = blockmlProject({
      dependencies: {
        "@blockml/core": blockmlCoreRange(),
        "@machineblocks/core": coreRange(),
        "@machineblocks/cli": "^0.0.1",
      },
      devDependencies: { "@blockml/cli": blockmlCliRange() },
    });

    const result = await execute(["update", "--no-install"], root);

    expect(result.code).toBe(0);
    const pkg = readPackage(root);
    expect(pkg.dependencies?.["@machineblocks/cli"]).toBe(cliRange());
    expect(pkg.devDependencies?.["@machineblocks/cli"]).toBeUndefined();
    expect(result.lines.join("\n")).toContain(`Updated dependencies.@machineblocks/cli from ^0.0.1 to ${cliRange()}`);
  });

  it("leaves a specifier that contains a colon", async () => {
    const root = blockmlProject({
      dependencies: { "@blockml/core": blockmlCoreRange(), "@machineblocks/core": "workspace:*", "@machineblocks/scad-library": scadLibraryRange() },
      devDependencies: {
        "@blockml/cli": blockmlCliRange(),
        "@machineblocks/cli": cliRange(),
        "@machineblocks/scad-render-target": renderTargetRange(),
      },
    });

    const result = await execute(["update", "--no-install"], root);

    expect(result.code).toBe(0);
    expect(readPackage(root).dependencies?.["@machineblocks/core"]).toBe("workspace:*");
    expect(result.lines.join("\n")).toContain("Left dependencies.@machineblocks/core at workspace:*");
    expect(result.lines.join("\n")).not.toContain("Next: npm install");
  });

  it("leaves package.json byte for byte when the ranges already match", async () => {
    const root = blockmlProject({
      dependencies: { "@blockml/core": blockmlCoreRange(), "@machineblocks/core": coreRange(), "@machineblocks/scad-library": scadLibraryRange() },
      devDependencies: {
        "@blockml/cli": blockmlCliRange(),
        "@machineblocks/cli": cliRange(),
        "@machineblocks/scad-render-target": renderTargetRange(),
      },
    });
    const before = readFileSync(join(root, "package.json"), "utf8");

    const skipped = await execute(["update", "--no-install"], root);
    expect(skipped.code).toBe(0);
    expect(skipped.lines).toEqual(["package.json already matches this CLI."]);
    expect(readFileSync(join(root, "package.json"), "utf8")).toBe(before);
    expect(existsSync(join(root, "node_modules"))).toBe(false);

    const installed = await execute(["update"], root);
    expect(installed.code).toBe(0);
    expect(installed.lines).toEqual(["package.json already matches this CLI."]);
    expect(existsSync(join(root, "node_modules"))).toBe(true);
    expect(readFileSync(join(root, "package.json"), "utf8")).toBe(before);
  });

  it("replaces an existing @machineblocks/render-target entry with @machineblocks/scad-render-target", async () => {
    const root = blockmlProject({
      dependencies: { "@blockml/core": blockmlCoreRange(), "@machineblocks/core": coreRange(), "@machineblocks/scad-library": scadLibraryRange() },
      devDependencies: {
        "@blockml/cli": blockmlCliRange(),
        "@machineblocks/cli": cliRange(),
        "@machineblocks/render-target": "^3.0.2",
      },
    });

    const result = await execute(["update", "--no-install"], root);

    expect(result.code).toBe(0);
    const pkg = readPackage(root);
    expect(pkg.devDependencies?.["@machineblocks/render-target"]).toBeUndefined();
    expect(pkg.devDependencies?.["@machineblocks/scad-render-target"]).toBe(renderTargetRange());
    expect(result.lines.join("\n")).toContain("Replaced devDependencies.@machineblocks/render-target with @machineblocks/scad-render-target");
  });

  it("writes nothing when the directory is not a BlockML project", async () => {
    const missing = emptyDir();
    const missingResult = await execute(["update", "--no-install"], missing);
    expect(missingResult.code).toBe(2);
    expect(missingResult.lines).toEqual(["Not a BlockML project. package.json is missing."]);
    expect(existsSync(join(missing, "package.json"))).toBe(false);

    const plain = emptyDir();
    const original = `${JSON.stringify({ name: "app", dependencies: { "@machineblocks/core": "^1.0.0" } }, null, 2)}\n`;
    writeFileSync(join(plain, "package.json"), original);
    const plainResult = await execute(["update"], plain);
    expect(plainResult.code).toBe(2);
    expect(plainResult.lines).toEqual(["Not a BlockML project. package.json has no blockml key."]);
    expect(readFileSync(join(plain, "package.json"), "utf8")).toBe(original);
    expect(existsSync(join(plain, "node_modules"))).toBe(false);

    const broken = emptyDir();
    writeFileSync(join(broken, "package.json"), "{");
    const brokenResult = await execute(["update"], broken);
    expect(brokenResult.code).toBe(2);
    expect(brokenResult.lines).toEqual(["Could not parse package.json."]);
    expect(readFileSync(join(broken, "package.json"), "utf8")).toBe("{");
  });

  it("writes nothing when a dependency field cannot hold a pin", async () => {
    const root = emptyDir();
    const original = `${JSON.stringify({ name: "app", blockml: {}, dependencies: [] })}\n`;
    writeFileSync(join(root, "package.json"), original);

    const result = await execute(["update", "--no-install"], root);

    expect(result.code).toBe(2);
    expect(result.lines).toEqual(["Could not update package.json dependencies."]);
    expect(readFileSync(join(root, "package.json"), "utf8")).toBe(original);
  });

  it("rejects an unexpected argument and an unknown option", async () => {
    const root = blockmlProject({});
    const before = readFileSync(join(root, "package.json"), "utf8");

    const positional = await execute(["update", "now"], root);
    expect(positional.code).toBe(2);
    expect(positional.lines[0]).toBe("Unexpected argument: now");
    expect(positional.lines.join("\n")).toContain("machineblocks update [--no-install]");

    const option = await execute(["update", "--force"], root);
    expect(option.code).toBe(2);
    expect(option.lines[0]).toBe("Unknown option: --force");
    expect(readFileSync(join(root, "package.json"), "utf8")).toBe(before);
  });
});

function hostPackage(): { version?: string; dependencies?: Record<string, string> } {
  return JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../package.json"), "utf8")) as {
    version?: string;
    dependencies?: Record<string, string>;
  };
}

function cliRange(): string {
  return `^${hostPackage().version ?? "0.0.0"}`;
}

function scadLibraryRange(): string {
  return hostPackage().dependencies?.["@machineblocks/scad-library"] ?? "";
}

function coreRange(): string {
  return hostPackage().dependencies?.["@machineblocks/core"] ?? "";
}

function installedLibrary(): string {
  return join(dirname(require.resolve("@machineblocks/scad-library/package.json")), "lib", "block.scad").replace(/\\/g, "/");
}

function renderTargetRange(): string {
  return hostPackage().dependencies?.["@machineblocks/scad-render-target"] ?? "";
}

function blockmlCliRange(): string {
  return hostPackage().dependencies?.["@blockml/cli"] ?? "";
}

function blockmlCoreRange(): string {
  return hostPackage().dependencies?.["@blockml/core"] ?? "";
}

function blockmlProject(pins: {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}): string {
  const root = emptyDir();
  writeFileSync(
    join(root, "package.json"),
    `${JSON.stringify(
      {
        name: "app",
        blockml: { library: "./blocks/com/example/bml/Library.bml" },
        ...pins,
      },
      null,
      2,
    )}\n`,
  );
  return root;
}

function emptyDir(): string {
  const root = mkdtempSync(join(tmpdir(), "mb-cli-"));
  directories.push(root);
  return root;
}

function coreTemplateDir(segment: string): string {
  return join(
    dirname(fileURLToPath(import.meta.url)),
    "../../machineblocks-core/blocks/com/machineblocks/bml/template",
    segment,
  );
}

function listTemplateFiles(dir: string, prefix = ""): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const relativeFile = prefix === "" ? entry.name : join(prefix, entry.name);
    if (entry.isDirectory()) {
      files.push(...listTemplateFiles(join(dir, entry.name), relativeFile));
    } else if (entry.isFile()) {
      files.push(relativeFile);
    }
  }
  return files.sort();
}

function expectOtherCorePackagesStay(original: string, copied: string, templatePackage: string): void {
  const identifiers = original.match(/com\.machineblocks\.bml(?:\.[A-Za-z0-9_]+)+/g) ?? [];
  for (const identifier of new Set(identifiers)) {
    if (identifier === templatePackage || identifier.startsWith(`${templatePackage}.`)) {
      continue;
    }
    expect(copied).toContain(identifier);
  }
}

function expectCopiedTemplatePackage(options: {
  root: string;
  sourceDir: string;
  sourceFiles: string[];
  sourcePackage: string;
  targetDir: string;
  targetPackage: string;
  lines: string[];
}): void {
  for (const name of options.sourceFiles) {
    const copiedPath = join(options.root, options.targetDir, name);
    const original = readFileSync(join(options.sourceDir, name));
    if (name.endsWith(".bml")) {
      const expected = original.toString("utf8").split(options.sourcePackage).join(options.targetPackage);
      const copied = readFileSync(copiedPath, "utf8");
      expect(copied).toBe(expected);
      expect(copied).toContain(options.targetPackage);
      expect(copied).not.toContain(options.sourcePackage);
      expectOtherCorePackagesStay(original.toString("utf8"), copied, options.sourcePackage);
    } else {
      expect(readFileSync(copiedPath)).toEqual(original);
    }
    expect(options.lines.join("\n")).toContain(`Created ${options.targetDir}/${name}`);
  }
}

interface PackageJson {
  blockml?: { library?: string };
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

function readPackage(root: string): PackageJson {
  return JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as PackageJson;
}

function project(
  options: { name?: string; mbLibPath?: string; target?: Record<string, unknown> } = {},
): string {
  const root = mkdtempSync(join(tmpdir(), "mb-cli-"));
  directories.push(root);
  const core = require.resolve("@blockml/core/blocks/org/blockml/bml/Library.bml");
  const machineblocks = require.resolve("@machineblocks/core/blocks/com/machineblocks/bml/Library.bml");
  const mbLibPath = "mbLibPath" in options ? options.mbLibPath : "/mb";
  const target = { ...(mbLibPath ? { mbLibPath } : {}), ...options.target };
  writeFileSync(
    join(root, "package.json"),
    `${JSON.stringify(
      {
        name: options.name ?? "fixture",
        type: "module",
        blockml: {
          srcDir: "blocks",
          extraLibraries: [core, machineblocks],
          ...(Object.keys(target).length > 0 ? { targets: { "machineblocks-v3-scad": target } } : {}),
        },
      },
      null,
      2,
    )}\n`,
  );
  mkdirSync(join(root, "blocks"), { recursive: true });
  return root;
}

function editPackage(root: string, edit: (pkg: Record<string, unknown>) => void): void {
  const path = join(root, "package.json");
  const pkg = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  edit(pkg);
  writeFileSync(path, `${JSON.stringify(pkg, null, 2)}\n`);
}

/** An engine package and the BlockML target package it names, both as project dependencies. */
function installFakeEngine(root: string, targetOptions: Record<string, unknown>): void {
  const install = (name: string, pkg: Record<string, unknown>) => {
    const directory = join(root, "node_modules", name);
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, "package.json"), JSON.stringify({ name, version: "1.0.0", type: "module", ...pkg }));
    return directory;
  };
  install("fake-engine", {
    machineblocks: {
      geometryEngine: {
        id: "fake",
        displayName: "Fake",
        apiVersion: 1,
        compileTarget: "fake-target",
        host: "./host.cjs",
        webview: "./webview.js",
      },
    },
  });
  const target = install("fake-target-package", {
    blockml: { target: { name: "fake-target", entry: "./index.js", options: targetOptions } },
  });
  writeFileSync(
    join(target, "index.js"),
    `export default () => ({
  name: "fake-target",
  accepts: ["document"],
  render: () => ({ files: [{ path: "Brick.txt", content: "com.example.bml.bricks.Brick" }], rootFiles: [], diagnostics: [] }),
});
`,
  );
  editPackage(root, (pkg) => (pkg.dependencies = { "fake-engine": "1.0.0", "fake-target-package": "1.0.0" }));
}

function writePresetCatalog(root: string, fqn: string): void {
  const parts = fqn.split(".");
  const name = parts[parts.length - 1] ?? "Presets";
  const packageFqn = parts.slice(0, -1).join(".");
  const directory = join(root, "blocks", ...parts.slice(0, -1));
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(directory, `${name}.bml`),
    `<?xml version="1.0"?>
<t:${name} xmlns="http://blockml.org/bml"
  xmlns:bml="org.blockml.bml.annotation.BmlAnnotation"
  xmlns:mbcore="com.machineblocks.bml.core"
  xmlns:bricks="com.machineblocks.bml.template.bricks"
  xmlns:t="${packageFqn}">
  <baseType>mbcore:BlockPresets(bricks:Standard)</baseType>
  <is>Another catalog</is>
  <aggregations>
    <presets override="true">
      <composition>
        <bricks:Standard bml:id="wide" name="Wide" size="{x:8,y:2,z:3}" />
      </composition>
    </presets>
  </aggregations>
</t:${name}>
`,
  );
}

/** The example brick of a generated MachineBlocks project. */
function writeExampleBrick(root: string): void {
  const directory = join(root, "blocks", "com", "acme", "bml", "test", "examples");
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(directory, "Brick.bml"),
    `<examples:Brick xmlns="http://blockml.org/bml"
  xmlns:examples="com.acme.bml.test.examples"
  xmlns:core="com.machineblocks.bml.core"
  xmlns:mbt="com.machineblocks.bml.type"
  xmlns:type="org.blockml.bml.type">
  <baseType>core:CompositeBlock</baseType>
  <is>A 2x4 example brick</is>
  <properties>
    <size type="mbt:SizeXYZ">
      <value>{x:2,y:4,z:3}</value>
    </size>
    <baseColor type="type:Color">
      <value>#EAC645</value>
    </baseColor>
  </properties>
  <aggregations>
    <_parts override="true">
      <composition>
        <core:NativeBlock size="\${ size }" baseColor="\${ baseColor }" baseCutoutType="Standard" studs="true" />
      </composition>
    </_parts>
  </aggregations>
</examples:Brick>
`,
  );
}

/** encodeDefines of the bound defaults plus the plan variables equal the customizer section assignments. */
function expectInvariant(content: string, plan: BindingPlan | undefined): void {
  expect(plan).toBeDefined();
  if (!plan) {
    return;
  }
  const values: Record<string, unknown> = {};
  for (const property of plan.properties) {
    if (property.status === "bound") {
      values[property.name] = property.value;
    }
  }
  const encoded = encodeDefines(plan, values, { configProfile: plan.config?.defaultProfile });
  expect(encoded.errors).toEqual([]);
  expect(encoded.ignored).toEqual([]);
  expect(encoded.defines.configProfile).toBe(plan.config?.defaultProfile);
  const section = content.slice(content.indexOf("/* Customization */"), content.indexOf("/* [Hidden] */"));
  const assignments: Record<string, ScadValue> = {};
  for (const line of section.split("\n")) {
    const match = /^([A-Za-z_][A-Za-z0-9_]*) = (.*)$/.exec(line);
    if (!match?.[1] || match[2] === undefined) {
      continue;
    }
    const text = match[2];
    let value: ScadValue | undefined;
    for (let index = text.indexOf(";"); index >= 0 && value === undefined; index = text.indexOf(";", index + 1)) {
      if (/^\s*(\/\/.*)?$/.test(text.slice(index + 1))) {
        value = parseScadLiteral(text.slice(0, index));
      }
    }
    expect(value, line).toBeDefined();
    assignments[match[1]] = value ?? null;
  }
  const variables = Object.fromEntries(plan.variables.map((variable) => [variable.name, variable.value]));
  expect({ ...variables, ...encoded.defines }).toEqual(assignments);
}

function writeBlock(root: string, fqn: string): void {
  writeType(root, fqn, "mbcore:Block", false);
}

function writeComposite(root: string, fqn: string): void {
  const parts = fqn.split(".");
  const name = parts[parts.length - 1] ?? "Stack";
  const packageFqn = parts.slice(0, -1).join(".");
  const directory = join(root, "blocks", ...parts.slice(0, -1));
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(directory, `${name}.bml`),
    `<?xml version="1.0"?>
<t:${name} xmlns="http://blockml.org/bml"
  xmlns:bml="org.blockml.bml.annotation.BmlAnnotation"
  xmlns:mbcore="com.machineblocks.bml.core"
  xmlns:t="${packageFqn}">
  <baseType>mbcore:CompositeBlock</baseType>
  <is>Two plates</is>
  <aggregations>
    <_parts override="true">
      <composition>
        <mbcore:NativeBlock bml:id="south" size="{x:4,y:2,z:1}" offset="{x:0,y:0,z:0}" />
        <mbcore:NativeBlock bml:id="north" size="{x:4,y:2,z:1}" offset="{x:0,y:2,z:0}" />
      </composition>
    </_parts>
  </aggregations>
</t:${name}>
`,
  );
}

function writeConfigSet(root: string, fqn: string, id: string, label: string): void {
  const parts = fqn.split(".");
  const name = parts[parts.length - 1] ?? "Set";
  const packageFqn = parts.slice(0, -1).join(".");
  const directory = join(root, "blocks", ...parts.slice(0, -1));
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(directory, `${name}.bml`),
    `<?xml version="1.0"?>
<config:${name} xmlns="http://blockml.org/bml"
  xmlns:bml="org.blockml.bml.annotation.BmlAnnotation"
  xmlns:config="${packageFqn}"
  xmlns:mbcore="com.machineblocks.bml.core">
  <baseType>mbcore:ConfigSet</baseType>
  <is>A config set</is>
  <aggregations>
    <profiles override="true">
      <composition>
        <mbcore:ConfigProfile bml:id="${id}" name="${label}" printerLayerHeight="0.2" />
      </composition>
    </profiles>
  </aggregations>
</config:${name}>
`,
  );
}

function writeNotes(root: string, fqn: string): void {
  writeType(root, fqn, "core:Documentation", true);
}

function writeType(root: string, fqn: string, baseType: string, documentation: boolean): void {
  const parts = fqn.split(".");
  const name = parts[parts.length - 1] ?? "Block";
  const packageFqn = parts.slice(0, -1).join(".");
  const directory = join(root, "blocks", ...parts.slice(0, -1));
  mkdirSync(directory, { recursive: true });
  const body = documentation
    ? `<documentation>Notes</documentation>`
    : `<aggregations>
    <parts>
      <composition>
        <mbcore:NativeBlock />
      </composition>
    </parts>
  </aggregations>`;
  writeFileSync(
    join(directory, `${name}.bml`),
    `<?xml version="1.0"?>
<t:${name} xmlns="http://blockml.org/bml"
  xmlns:core="org.blockml.bml.core"
  xmlns:mbcore="com.machineblocks.bml.core"
  xmlns:t="${packageFqn}">
  <baseType>${baseType}</baseType>
  <is>A fixture</is>
  ${body}
</t:${name}>
`,
  );
}

function scad(root: string, path: string): string {
  return join(root, "scad", path);
}
