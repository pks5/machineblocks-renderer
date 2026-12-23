import { createRequire } from "node:module";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { initProject } from "@blockml/cli";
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

describe("machineblocks compile", () => {
  it("mirrors the package hierarchy of a recursive selector under scad", () => {
    const root = project();
    writeBlock(root, "com.example.bml.bricks.Brick");
    writeBlock(root, "com.example.bml.wheels.Wheel");

    const result = execute(["compile", "com.example.bml.**"], root);

    expect(result.code).toBe(0);
    expect(existsSync(scad(root, "com/example/bml/bricks/Brick.scad"))).toBe(true);
    expect(existsSync(scad(root, "com/example/bml/wheels/Wheel.scad"))).toBe(true);
    const map = JSON.parse(readFileSync(scad(root, "com/example/bml/bricks/Brick.scad.map"), "utf8")) as {
      version?: number;
    };
    expect(map.version).toBe(3);
  });

  it("assigns a composite size once from the parts list", () => {
    const root = project();
    writeComposite(root, "com.example.bml.bricks.Stack");

    const result = execute(["compile", "com.example.bml.bricks.Stack"], root);

    expect(result.code).toBe(0);
    const text = readFileSync(scad(root, "com/example/bml/bricks/Stack.scad"), "utf8");
    expect(text).toContain("size = mb_parts_total_size(gen_parts);");
    expect(text).not.toContain("size = mb_param_size");
    expect(text.match(/^\s*size = .*$/gm)).toEqual(["    size = mb_parts_total_size(gen_parts);"]);
    expect(text.indexOf("size = mb_parts_total_size(gen_parts);")).toBeLessThan(text.indexOf("gen_assembly = mb_assembly"));
  });

  it("uses the first project ConfigSet, then a named set", () => {
    const root = project();
    writeBlock(root, "com.example.bml.bricks.Brick");
    writeConfigSet(root, "com.example.bml.config.Later", "beta", "Beta");
    writeConfigSet(root, "com.example.bml.config.First", "alpha", "Alpha");

    const chosen = execute(["compile", "com.example.bml.bricks.Brick"], root);
    expect(chosen.code).toBe(0);
    const first = readFileSync(scad(root, "com/example/bml/bricks/Brick.scad"), "utf8");
    expect(first).toContain('configProfile = "alpha"; // [alpha:Alpha]');
    expect(first).toContain("use <../config/First.scad>;");
    expect(first).toContain("mb__com__example__bml__config__First__func__config(configProfile);");
    expect(first).not.toContain("DefaultConfigSet");

    const named = execute(["compile", "com.example.bml.bricks.Brick", "--config-set", "com.example.bml.config.Later"], root);
    expect(named.code).toBe(0);
    const later = readFileSync(scad(root, "com/example/bml/bricks/Brick.scad"), "utf8");
    expect(later).toContain('configProfile = "beta"; // [beta:Beta]');
    expect(later).toContain("mb__com__example__bml__config__Later__func__config(configProfile);");
  });

  it("falls back to the first ConfigSet in @machineblocks/core", () => {
    const root = project();
    writeBlock(root, "com.example.bml.bricks.Brick");

    const result = execute(["compile", "com.example.bml.bricks.Brick"], root);

    expect(result.code).toBe(0);
    const text = readFileSync(scad(root, "com/example/bml/bricks/Brick.scad"), "utf8");
    expect(text).toContain('configProfile = "fine"; // [fine:Fine, standard:Standard]');
    expect(text).toContain("mb__com__machineblocks__bml__config__DefaultConfigSet__func__config(configProfile);");
    expect(text).toContain("DefaultConfigSet.scad");
  });

  it("uses the project root when the project is @machineblocks/core", () => {
    const root = project({ name: "@machineblocks/core", mbLibPath: undefined, coreLib: true });
    writeBlock(root, "com.example.bml.bricks.Brick");

    const result = execute(["compile", "com.example.bml.bricks.Brick"], root);

    expect(result.code).toBe(0);
    const text = readFileSync(scad(root, "com/example/bml/bricks/Brick.scad"), "utf8");
    expect(text).toContain("use <../../../../../lib/block.scad>;");
  });

  it("keeps a configured mbLibPath when the project is @machineblocks/core", () => {
    const root = project({ name: "@machineblocks/core", mbLibPath: "/mb", coreLib: true });
    writeBlock(root, "com.example.bml.bricks.Brick");

    const result = execute(["compile", "com.example.bml.bricks.Brick"], root);

    expect(result.code).toBe(0);
    const text = readFileSync(scad(root, "com/example/bml/bricks/Brick.scad"), "utf8");
    expect(text).toContain("mb/lib/block.scad");
    expect(text).not.toContain("use <../../../../../lib/block.scad>;");
  });

  it("uses the installed core when the core package has no lib/block.scad", () => {
    const root = project({ name: "@machineblocks/core", mbLibPath: undefined });
    writeBlock(root, "com.example.bml.bricks.Brick");

    const result = execute(["compile", "com.example.bml.bricks.Brick"], root);

    expect(result.code).toBe(0);
    const text = readFileSync(scad(root, "com/example/bml/bricks/Brick.scad"), "utf8");
    expect(text).toContain("node_modules/@machineblocks/core/lib/block.scad");
  });

  it("uses the installed core for a consumer project", () => {
    const root = project({ mbLibPath: undefined });
    writeBlock(root, "com.example.bml.bricks.Brick");

    const result = execute(["compile", "com.example.bml.bricks.Brick"], root);

    expect(result.code).toBe(0);
    const text = readFileSync(scad(root, "com/example/bml/bricks/Brick.scad"), "utf8");
    expect(text).toContain("node_modules/@machineblocks/core/lib/block.scad");
  });

  it("rejects --config-set when the selection is a ConfigSet", () => {
    const root = project();
    writeConfigSet(root, "com.example.bml.config.First", "alpha", "Alpha");

    const blocked = execute(
      ["compile", "com.example.bml.config.First", "--config-set", "com.machineblocks.bml.config.DefaultConfigSet"],
      root,
    );
    expect(blocked.code).toBe(1);
    expect(blocked.lines.join("\n")).toContain("MB_CONFIG_SET_UNEXPECTED");
    expect(existsSync(scad(root, "com/example/bml/config/First.scad"))).toBe(false);

    const compiled = execute(["compile", "com.example.bml.config.First"], root);
    expect(compiled.code).toBe(0);
    const text = readFileSync(scad(root, "com/example/bml/config/First.scad"), "utf8");
    expect(text).toContain("mb__com__example__bml__config__First__func__config(profile)");
    expect(text).toContain('["printerLayerHeight", 0.2]');
    expect(text).not.toContain("configProfile");
  });

  it("rejects a --config-set that is not a concrete ConfigSet", () => {
    const root = project();
    writeBlock(root, "com.example.bml.bricks.Brick");

    const result = execute(["compile", "com.example.bml.bricks.Brick", "--config-set", "com.machineblocks.bml.core.ConfigSet"], root);

    expect(result.code).toBe(1);
    expect(result.lines.join("\n")).toContain("MB_CONFIG_SET_UNKNOWN");
    expect(existsSync(scad(root, "com/example/bml/bricks/Brick.scad"))).toBe(false);
  });

  it("rejects the removed mapping flags", () => {
    const root = project();
    writeBlock(root, "com.example.models.Brick");

    for (const flag of ["--source-package", "--target-package"]) {
      const result = execute(["compile", "com.example.models.Brick", flag, "com.example.scad"], root);
      expect(result.code).toBe(2);
      expect(result.lines[0]).toBe(`Unknown option: ${flag}`);
    }
    expect(existsSync(join(root, "scad"))).toBe(false);
  });

  it("writes a BlockPresets catalog beside the target block and beside the catalog", () => {
    const root = project();

    const result = execute(["compile", "com.machineblocks.bml.bricks.StandardPresets"], root);

    expect(result.code).toBe(0, result.lines.join("\n"));
    const jsonPath = scad(root, "com/machineblocks/bml/bricks/Standard.json");
    expect(existsSync(jsonPath)).toBe(true);
    const catalogJsonPath = scad(root, "com/machineblocks/bml/bricks/StandardPresets.json");
    expect(readFileSync(catalogJsonPath, "utf8")).toBe(readFileSync(jsonPath, "utf8"));
    expect(existsSync(scad(root, "com/machineblocks/bml/bricks/StandardPresets.scad"))).toBe(false);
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

  it("rejects two BlockPresets catalogs for the same target", () => {
    const root = project();
    writePresetCatalog(root, "com.machineblocks.bml.bricks.ExtraPresets");

    const result = execute(["compile", "com.machineblocks.bml.bricks.**"], root);

    expect(result.code).toBe(1);
    expect(result.lines.join("\n")).toContain("MB_TARGET_COLLISION");
    expect(result.lines.join("\n")).toContain("Standard.json");
    expect(existsSync(scad(root, "com/machineblocks/bml/bricks/Standard.json"))).toBe(false);
  });

  it("keeps independent package trees in one selector", () => {
    const root = project();
    writeBlock(root, "com.alpha.demo.bml.Brick");
    writeBlock(root, "org.beta.demo.bml.Wheel");

    const result = execute(["compile", "*.*.demo.bml.*"], root);

    expect(result.code).toBe(0);
    expect(existsSync(scad(root, "com/alpha/demo/bml/Brick.scad"))).toBe(true);
    expect(existsSync(scad(root, "org/beta/demo/bml/Wheel.scad"))).toBe(true);
  });

  it("skips documentation and fails when no block remains", () => {
    const root = project();
    writeBlock(root, "com.example.bml.bricks.Brick");
    writeNotes(root, "com.example.bml.bricks.Notes");

    const compiled = execute(["compile", "com.example.bml.**"], root);
    expect(compiled.code).toBe(0);
    expect(existsSync(scad(root, "com/example/bml/bricks/Brick.scad"))).toBe(true);
    expect(existsSync(scad(root, "com/example/bml/bricks/Notes.scad"))).toBe(false);

    const notesOnly = project();
    writeNotes(notesOnly, "com.example.bml.bricks.Notes");
    const empty = execute(["compile", "com.example.bml.**"], notesOnly);
    expect(empty.code).toBe(1);
    expect(empty.lines.join("\n")).toContain("MB_SELECTOR_EMPTY");
  });

  it("compiles packages with any number of bml segments under their FQN path", () => {
    const root = project();
    writeBlock(root, "net.example.plain.Brick");
    writeBlock(root, "net.bml.example.bml.Brick");

    const result = execute(["compile", "net.**"], root);

    expect(result.code).toBe(0);
    const plain = readFileSync(scad(root, "net/example/plain/Brick.scad"), "utf8");
    expect(plain).toContain("module mb__net__example__plain__Brick(");
    expect(existsSync(scad(root, "net/bml/example/bml/Brick.scad"))).toBe(true);
    expect(existsSync(join(root, "blocks/net/example/plain/Brick.scad"))).toBe(false);
  });

  it("writes to --out, else to blockml.targets outputDir, and never into the source folder", () => {
    const configured = project({ target: { outputDir: "generated" } });
    writeBlock(configured, "com.example.bml.Brick");
    const byPackage = execute(["compile", "com.example.bml.Brick"], configured);
    expect(byPackage.code).toBe(0);
    expect(byPackage.lines).toEqual([`Wrote 2 file(s) to ${join(configured, "generated")}`]);
    expect(existsSync(join(configured, "generated/com/example/bml/Brick.scad"))).toBe(true);
    expect(existsSync(join(configured, "generated/com/example/bml/Brick.scad.map"))).toBe(true);

    const byFlag = execute(["compile", "com.example.bml.Brick", "--out", "dist/scad"], configured);
    expect(byFlag.code).toBe(0);
    expect(existsSync(join(configured, "dist/scad/com/example/bml/Brick.scad"))).toBe(true);
    expect(existsSync(join(configured, "scad"))).toBe(false);
    expect(existsSync(join(configured, "blocks/com/example/bml/Brick.scad"))).toBe(false);

    const missing = execute(["compile", "com.example.bml.Brick", "--out"], configured);
    expect(missing.code).toBe(2);
    expect(missing.lines[0]).toBe("--out requires a directory.");
  });

  it("resolves a relative mbLibPath from package.json against the project root", () => {
    const root = project({ mbLibPath: "vendor/mb" });
    writeBlock(root, "com.example.bml.Brick");

    const result = execute(["compile", "com.example.bml.Brick"], root);

    expect(result.code).toBe(0);
    expect(readFileSync(scad(root, "com/example/bml/Brick.scad"), "utf8")).toContain(
      "use <../../../../vendor/mb/lib/block.scad>;",
    );
  });

  it("ignores blockml.config.json", () => {
    const root = project();
    writeFileSync(join(root, "blockml.config.json"), JSON.stringify({ srcDir: "elsewhere", outDir: "nope" }));
    writeBlock(root, "com.example.bml.Brick");

    const result = execute(["compile", "com.example.bml.Brick"], root);

    expect(result.code).toBe(0);
    expect(existsSync(scad(root, "com/example/bml/Brick.scad"))).toBe(true);
    expect(existsSync(join(root, "nope"))).toBe(false);
  });

  it("exits 1 when the project registry cannot be bootstrapped", () => {
    const root = project();
    writeFileSync(join(root, "blocks/Broken.bml"), "<not-xml");
    const result = execute(["compile", "com.example.bml.Brick"], root);
    expect(result.code).toBe(1);
    expect(result.lines.join("\n").length).toBeGreaterThan(0);
  });

  it("exits 2 when compile runs outside a BlockML project", () => {
    const root = emptyDir();
    const result = execute(["compile", "com.example.bml.Brick"], root);
    expect(result.code).toBe(2);
    expect(result.lines[0]?.length).toBeGreaterThan(0);
  });

  it("rejects a selector scanTypes cannot parse", () => {
    const root = project();
    writeBlock(root, "com.example.bml.Brick");
    const result = execute(["compile", "***"], root);
    expect(result.code).toBe(2);
    expect(existsSync(join(root, "scad"))).toBe(false);
  });

  it("validates a project without registering a write", () => {
    const root = project();
    writeBlock(root, "com.example.bml.Brick");

    const result = execute(["validate"], root);

    expect(result.code).toBe(0);
    expect(existsSync(scad(root, "com/example/bml/Brick.scad"))).toBe(false);
  });
});

describe("machineblocks init", () => {
  it("records the MachineBlocks profile and skips install when --no-install is set", () => {
    const root = emptyDir();

    const result = execute(["init", "com.example.bml", "--no-install"], root);

    expect(result.code).toBe(0);
    const pkg = readPackage(root);
    expect(pkg.blockml).toEqual({ library: "./blocks/com/example/bml/Library.bml" });
    expect(pkg.dependencies?.["@blockml/core"]).toBeDefined();
    expect(pkg.dependencies?.["@machineblocks/core"]).toBe(coreRange());
    const dependencyNames = Object.keys(pkg.dependencies ?? {});
    expect(dependencyNames.indexOf("@machineblocks/core")).toBe(dependencyNames.indexOf("@blockml/core") + 1);
    expect(pkg.devDependencies?.["@blockml/cli"]).toBeDefined();
    expect(pkg.devDependencies?.["@machineblocks/cli"]).toBe(cliRange());
    expect(pkg.devDependencies?.["@machineblocks/render-target"]).toBe(renderTargetRange());
    const library = readFileSync(join(root, "blocks/com/example/bml/Library.bml"), "utf8");
    expect(library).toContain("org.blockml.bml");
    expect(library).toContain('xmlns:mb="com.machineblocks.bml"');
    expect(library).toContain("<mb:Library");
    expect(existsSync(join(root, "AGENTS.md"))).toBe(false);
    expect(existsSync(join(root, "node_modules"))).toBe(false);
    expect(readFileSync(join(root, "CLAUDE.md"), "utf8")).toBe("@AGENTS.md\n");
    expect(result.lines.join("\n")).toContain("npx blockml agents-md generate");
  });

  it("does not duplicate the profile on a second run", () => {
    const root = emptyDir();
    expect(execute(["init", "com.example.bml"], root).code).toBe(0);
    const library = readFileSync(join(root, "blocks/com/example/bml/Library.bml"), "utf8");
    const configSet = readFileSync(join(root, "blocks/com/example/bml/DefaultConfigSet.bml"), "utf8");
    const pkg = readFileSync(join(root, "package.json"), "utf8");

    const again = execute(["init", "com.example.bml"], root);

    expect(again.code).toBe(0);
    expect(again.lines.join("\n")).toContain("Skipped existing @machineblocks/cli");
    expect(again.lines.join("\n")).toContain("Skipped existing @machineblocks/core");
    expect(again.lines.join("\n")).toContain("Skipped existing @machineblocks/render-target");
    expect(again.lines.join("\n")).toContain("Skipped existing com.machineblocks.bml.Library");
    expect(again.lines.join("\n")).toContain("Skipped existing blocks/com/example/bml/DefaultConfigSet.bml");
    expect(readFileSync(join(root, "blocks/com/example/bml/Library.bml"), "utf8")).toBe(library);
    expect(readFileSync(join(root, "blocks/com/example/bml/DefaultConfigSet.bml"), "utf8")).toBe(configSet);
    expect(readFileSync(join(root, "package.json"), "utf8")).toBe(pkg);
  });

  it("adds the library dependency to a project blockml init already created", () => {
    const root = emptyDir();
    expect(initProject({ packageFqn: "com.example.bml", rootDir: root, noInstall: true }).code).toBe(0);
    const before = readFileSync(join(root, "blocks/com/example/bml/Library.bml"), "utf8");
    expect(before).not.toContain("com.machineblocks.bml");

    const result = execute(["init", "com.example.bml"], root);

    expect(result.code).toBe(0);
    const library = readFileSync(join(root, "blocks/com/example/bml/Library.bml"), "utf8");
    expect(library).toContain("org.blockml.bml");
    expect(library).toContain("<mb:Library");
    expect(readPackage(root).devDependencies?.["@machineblocks/cli"]).toBe(cliRange());
    expect(readFileSync(join(root, "blocks/com/example/bml/DefaultConfigSet.bml"), "utf8")).toContain(
      '<core:ConfigProfile bml:id="default" name="default" />',
    );
  });

  it("leaves an existing dependencies entry in place", () => {
    const root = emptyDir();
    expect(initProject({ packageFqn: "com.example.bml", rootDir: root, noInstall: true }).code).toBe(0);
    const pkg = readPackage(root);
    pkg.dependencies = { ...pkg.dependencies, "@machineblocks/cli": "1.2.3" };
    writeFileSync(join(root, "package.json"), `${JSON.stringify(pkg, null, 2)}\n`);

    const result = execute(["init", "com.example.bml"], root);

    expect(result.code).toBe(0);
    const after = readPackage(root);
    expect(after.dependencies?.["@machineblocks/cli"]).toBe("1.2.3");
    expect(after.devDependencies?.["@machineblocks/cli"]).toBeUndefined();
  });

  it("leaves an existing @machineblocks/core dependency in place", () => {
    const root = emptyDir();
    expect(initProject({ packageFqn: "com.example.bml", rootDir: root, noInstall: true }).code).toBe(0);
    const pkg = readPackage(root);
    pkg.dependencies = { ...pkg.dependencies, "@machineblocks/core": "9.9.9" };
    writeFileSync(join(root, "package.json"), `${JSON.stringify(pkg, null, 2)}\n`);

    const result = execute(["init", "com.example.bml", "--no-install"], root);

    expect(result.code).toBe(0);
    expect(result.lines.join("\n")).toContain("Skipped existing @machineblocks/core");
    expect(readPackage(root).dependencies?.["@machineblocks/core"]).toBe("9.9.9");
  });

  it("writes one empty default profile and leaves an existing ConfigSet in place", () => {
    const root = emptyDir();

    const result = execute(["init", "com.example.bml", "--no-install"], root);

    expect(result.code).toBe(0);
    const path = join(root, "blocks/com/example/bml/DefaultConfigSet.bml");
    const text = readFileSync(path, "utf8");
    expect(text).toContain("core:ConfigSet");
    expect(text).toContain('<core:ConfigProfile bml:id="default" name="default" />');
    expect(text).not.toContain("printer");
    expect(result.lines.join("\n")).toContain("Created blocks/com/example/bml/DefaultConfigSet.bml");

    writeFileSync(path, "keep\n");
    const again = execute(["init", "com.example.bml", "--no-install"], root);

    expect(again.code).toBe(0);
    expect(again.lines.join("\n")).toContain("Skipped existing blocks/com/example/bml/DefaultConfigSet.bml");
    expect(readFileSync(path, "utf8")).toBe("keep\n");
  });

  it("rejects an invalid package FQN", () => {
    const root = emptyDir();

    const result = execute(["init", "Library"], root);

    expect(result.code).toBe(2);
    expect(result.lines.join("\n")).toContain("Invalid package FQN");
    expect(existsSync(join(root, "blocks"))).toBe(false);
  });

  it("writes the library under --src", () => {
    const root = emptyDir();
    const result = execute(["init", "com.example.bml", "--src", "src", "--no-install"], root);
    expect(result.code).toBe(0);
    expect(existsSync(join(root, "src/com/example/bml/Library.bml"))).toBe(true);
    expect(existsSync(join(root, "src/com/example/bml/DefaultConfigSet.bml"))).toBe(true);
  });

  it("accepts a package FQN without a bml segment and does not warn", () => {
    const root = emptyDir();

    const result = execute(["init", "com.example.models"], root);

    expect(result.code).toBe(0);
    expect(result.lines.join("\n")).not.toContain("bml segment");
    expect(readFileSync(join(root, "blocks/com/example/models/Library.bml"), "utf8")).toContain("<mb:Library");
  });

  it("adds MachineBlocks CLI instructions when it generates AGENTS.md", () => {
    const root = emptyDir();

    const result = execute(["init", "com.example.bml"], root);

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

  it("overwrites AGENTS.md on a BlockML project", () => {
    const root = emptyDir();
    expect(execute(["init", "com.example.bml", "--no-install"], root).code).toBe(0);
    writeFileSync(join(root, "AGENTS.md"), "keep\n");

    const result = execute(["init", "com.example.bml"], root);

    expect(result.code).toBe(0);
    expect(readFileSync(join(root, "AGENTS.md"), "utf8")).toContain("# BlockML Project Instructions");
    expect(result.lines.join("\n")).toContain("Updated AGENTS.md");
    expect(existsSync(join(root, "AGENTS.md.pre-blockml"))).toBe(false);
  });

  it("renames a foreign AGENTS.md before writing and still runs preflight with --no-install", () => {
    const root = emptyDir();
    writeFileSync(join(root, "package.json"), `${JSON.stringify({ name: "app" })}\n`);
    writeFileSync(join(root, "AGENTS.md"), "foreign\n");

    const result = execute(["init", "com.example.bml", "--no-install"], root);

    expect(result.code).toBe(0);
    expect(readFileSync(join(root, "AGENTS.md.pre-blockml"), "utf8")).toBe("foreign\n");
    expect(existsSync(join(root, "AGENTS.md"))).toBe(false);
    expect(result.lines.join("\n")).toContain("Renamed AGENTS.md to AGENTS.md.pre-blockml");
    expect(readPackage(root).devDependencies?.["@machineblocks/cli"]).toBe(cliRange());
    expect(existsSync(join(root, "node_modules"))).toBe(false);
  });

  it("keeps the foreign AGENTS.md and writes a generated one", () => {
    const root = emptyDir();
    writeFileSync(join(root, "AGENTS.md"), "foreign\n");

    const result = execute(["init", "com.example.bml"], root);

    expect(result.code).toBe(0);
    expect(readFileSync(join(root, "AGENTS.md.pre-blockml"), "utf8")).toBe("foreign\n");
    expect(readFileSync(join(root, "AGENTS.md"), "utf8")).toContain("# BlockML Project Instructions");
  });

  it("stops before writing when AGENTS.md.pre-blockml already exists", () => {
    const root = emptyDir();
    writeFileSync(join(root, "package.json"), `${JSON.stringify({ name: "app" })}\n`);
    writeFileSync(join(root, "AGENTS.md"), "foreign\n");
    writeFileSync(join(root, "AGENTS.md.pre-blockml"), "backup\n");

    const result = execute(["init", "com.example.bml"], root);

    expect(result.code).toBe(2);
    expect(result.lines.join("\n")).toContain("AGENTS.md.pre-blockml already exists.");
    expect(existsSync(join(root, "blocks"))).toBe(false);
    expect(readFileSync(join(root, "AGENTS.md"), "utf8")).toBe("foreign\n");
    expect(readFileSync(join(root, "AGENTS.md.pre-blockml"), "utf8")).toBe("backup\n");
    expect(readPackage(root).blockml).toBeUndefined();
    expect(readPackage(root).devDependencies?.["@machineblocks/cli"]).toBeUndefined();
  });

  it("stops before writing when package.json cannot be parsed", () => {
    const root = emptyDir();
    writeFileSync(join(root, "package.json"), "{");
    writeFileSync(join(root, "AGENTS.md"), "foreign\n");

    const result = execute(["init", "com.example.bml"], root);

    expect(result.code).toBe(2);
    expect(result.lines.join("\n")).toContain("Could not parse package.json.");
    expect(existsSync(join(root, "blocks"))).toBe(false);
    expect(readFileSync(join(root, "AGENTS.md"), "utf8")).toBe("foreign\n");
    expect(existsSync(join(root, "AGENTS.md.pre-blockml"))).toBe(false);
  });

  it("shows init help", () => {
    const root = emptyDir();

    const command = execute(["init", "--help"], root);
    const general = execute(["--help"], root);

    expect(command.code).toBe(0);
    expect(command.lines.join("\n")).toContain("machineblocks init <package-fqn> [--src dir] [--no-install]");
    expect(command.lines.join("\n")).toContain("--no-install");
    expect(command.lines.join("\n")).not.toContain("--install");
    expect(general.code).toBe(0);
    expect(general.lines.join("\n")).toContain("machineblocks init <package-fqn> [--src dir] [--no-install]");
  });
});

describe("machineblocks update", () => {
  it("rewrites registry ranges to this host and skips install when --no-install is set", () => {
    const root = blockmlProject({
      dependencies: { "@blockml/core": "^1.0.0", "@machineblocks/core": "^1.0.0" },
      devDependencies: { "@blockml/cli": "^0.1.0", "@machineblocks/cli": "^0.0.1" },
    });
    mkdirSync(join(root, "blocks"));
    writeFileSync(join(root, "blocks/keep.bml"), "stay\n");
    writeFileSync(join(root, "AGENTS.md"), "stay\n");
    writeFileSync(join(root, "CLAUDE.md"), "stay\n");

    const result = execute(["update", "--no-install"], root);

    expect(result.code).toBe(0);
    const pkg = readPackage(root);
    expect(pkg.dependencies?.["@blockml/core"]).toBe(blockmlCoreRange());
    expect(pkg.dependencies?.["@machineblocks/core"]).toBe(coreRange());
    expect(pkg.devDependencies?.["@blockml/cli"]).toBe(blockmlCliRange());
    expect(pkg.devDependencies?.["@machineblocks/cli"]).toBe(cliRange());
    expect(pkg.devDependencies?.["@machineblocks/render-target"]).toBe(renderTargetRange());
    expect(result.lines.join("\n")).toContain(`Updated devDependencies.@machineblocks/cli from ^0.0.1 to ${cliRange()}`);
    expect(result.lines.join("\n")).toContain("Next: npm install");
    expect(existsSync(join(root, "node_modules"))).toBe(false);
    expect(readFileSync(join(root, "blocks/keep.bml"), "utf8")).toBe("stay\n");
    expect(readFileSync(join(root, "AGENTS.md"), "utf8")).toBe("stay\n");
    expect(readFileSync(join(root, "CLAUDE.md"), "utf8")).toBe("stay\n");
  });

  it("adds missing pins in the init fields", () => {
    const root = blockmlProject({});

    const result = execute(["update", "--no-install"], root);

    expect(result.code).toBe(0);
    const pkg = readPackage(root);
    expect(pkg.dependencies?.["@blockml/core"]).toBe(blockmlCoreRange());
    expect(pkg.dependencies?.["@machineblocks/core"]).toBe(coreRange());
    expect(pkg.devDependencies?.["@blockml/cli"]).toBe(blockmlCliRange());
    expect(pkg.devDependencies?.["@machineblocks/cli"]).toBe(cliRange());
    expect(result.lines.join("\n")).toContain(`Added devDependencies.@machineblocks/cli ${cliRange()}`);
    expect(result.lines.join("\n")).toContain(`Added devDependencies.@machineblocks/render-target ${renderTargetRange()}`);
    expect(result.lines.join("\n")).toContain(`Added dependencies.@machineblocks/core ${coreRange()}`);
  });

  it("updates a pin that already lives in another dependency field", () => {
    const root = blockmlProject({
      dependencies: {
        "@blockml/core": blockmlCoreRange(),
        "@machineblocks/core": coreRange(),
        "@machineblocks/cli": "^0.0.1",
      },
      devDependencies: { "@blockml/cli": blockmlCliRange() },
    });

    const result = execute(["update", "--no-install"], root);

    expect(result.code).toBe(0);
    const pkg = readPackage(root);
    expect(pkg.dependencies?.["@machineblocks/cli"]).toBe(cliRange());
    expect(pkg.devDependencies?.["@machineblocks/cli"]).toBeUndefined();
    expect(result.lines.join("\n")).toContain(`Updated dependencies.@machineblocks/cli from ^0.0.1 to ${cliRange()}`);
  });

  it("leaves a specifier that contains a colon", () => {
    const root = blockmlProject({
      dependencies: { "@blockml/core": blockmlCoreRange(), "@machineblocks/core": "workspace:*" },
      devDependencies: {
        "@blockml/cli": blockmlCliRange(),
        "@machineblocks/cli": cliRange(),
        "@machineblocks/render-target": renderTargetRange(),
      },
    });

    const result = execute(["update", "--no-install"], root);

    expect(result.code).toBe(0);
    expect(readPackage(root).dependencies?.["@machineblocks/core"]).toBe("workspace:*");
    expect(result.lines.join("\n")).toContain("Left dependencies.@machineblocks/core at workspace:*");
    expect(result.lines.join("\n")).not.toContain("Next: npm install");
  });

  it("leaves package.json byte for byte when the ranges already match", () => {
    const root = blockmlProject({
      dependencies: { "@blockml/core": blockmlCoreRange(), "@machineblocks/core": coreRange() },
      devDependencies: {
        "@blockml/cli": blockmlCliRange(),
        "@machineblocks/cli": cliRange(),
        "@machineblocks/render-target": renderTargetRange(),
      },
    });
    const before = readFileSync(join(root, "package.json"), "utf8");

    const skipped = execute(["update", "--no-install"], root);
    expect(skipped.code).toBe(0);
    expect(skipped.lines).toEqual(["package.json already matches this CLI."]);
    expect(readFileSync(join(root, "package.json"), "utf8")).toBe(before);
    expect(existsSync(join(root, "node_modules"))).toBe(false);

    const installed = execute(["update"], root);
    expect(installed.code).toBe(0);
    expect(installed.lines).toEqual(["package.json already matches this CLI."]);
    expect(existsSync(join(root, "node_modules"))).toBe(true);
    expect(readFileSync(join(root, "package.json"), "utf8")).toBe(before);
  });

  it("writes nothing when the directory is not a BlockML project", () => {
    const missing = emptyDir();
    const missingResult = execute(["update", "--no-install"], missing);
    expect(missingResult.code).toBe(2);
    expect(missingResult.lines).toEqual(["Not a BlockML project. package.json is missing."]);
    expect(existsSync(join(missing, "package.json"))).toBe(false);

    const plain = emptyDir();
    const original = `${JSON.stringify({ name: "app", dependencies: { "@machineblocks/core": "^1.0.0" } }, null, 2)}\n`;
    writeFileSync(join(plain, "package.json"), original);
    const plainResult = execute(["update"], plain);
    expect(plainResult.code).toBe(2);
    expect(plainResult.lines).toEqual(["Not a BlockML project. package.json has no blockml key."]);
    expect(readFileSync(join(plain, "package.json"), "utf8")).toBe(original);
    expect(existsSync(join(plain, "node_modules"))).toBe(false);

    const broken = emptyDir();
    writeFileSync(join(broken, "package.json"), "{");
    const brokenResult = execute(["update"], broken);
    expect(brokenResult.code).toBe(2);
    expect(brokenResult.lines).toEqual(["Could not parse package.json."]);
    expect(readFileSync(join(broken, "package.json"), "utf8")).toBe("{");
  });

  it("writes nothing when a dependency field cannot hold a pin", () => {
    const root = emptyDir();
    const original = `${JSON.stringify({ name: "app", blockml: {}, dependencies: [] })}\n`;
    writeFileSync(join(root, "package.json"), original);

    const result = execute(["update", "--no-install"], root);

    expect(result.code).toBe(2);
    expect(result.lines).toEqual(["Could not update package.json dependencies."]);
    expect(readFileSync(join(root, "package.json"), "utf8")).toBe(original);
  });

  it("rejects an unexpected argument and an unknown option", () => {
    const root = blockmlProject({});
    const before = readFileSync(join(root, "package.json"), "utf8");

    const positional = execute(["update", "now"], root);
    expect(positional.code).toBe(2);
    expect(positional.lines[0]).toBe("Unexpected argument: now");
    expect(positional.lines.join("\n")).toContain("machineblocks update [--no-install]");

    const option = execute(["update", "--force"], root);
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

function coreRange(): string {
  return hostPackage().dependencies?.["@machineblocks/core"] ?? "";
}

function renderTargetRange(): string {
  return hostPackage().dependencies?.["@machineblocks/render-target"] ?? "";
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

interface PackageJson {
  blockml?: { library?: string };
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

function readPackage(root: string): PackageJson {
  return JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as PackageJson;
}

function project(
  options: { name?: string; mbLibPath?: string; coreLib?: boolean; target?: Record<string, unknown> } = {},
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
  if (options.coreLib) {
    mkdirSync(join(root, "lib"), { recursive: true });
    writeFileSync(join(root, "lib", "block.scad"), "");
  }
  return root;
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
  xmlns:bricks="com.machineblocks.bml.bricks"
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
