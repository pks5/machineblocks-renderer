import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { validate, type ValidateReport } from "@machineblocks/cli";
import { execute } from "../src/execute.js";

const directories: string[] = [];

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("machineblocks validate", () => {
  it("validates one file against the project registry", async () => {
    const root = project();
    writeBlock(root, "com.example.bml.Brick");

    const result = await execute(["validate", "blocks/com/example/bml/Brick.bml"], root);

    expect(result.code).toBe(0);
    expect(result.lines.at(-1)).toBe(
      "Validation succeeded. Tested 1 block, 0 with errors, 0 warnings, 0 recommendations.",
    );
  });

  it("reports a missing file", async () => {
    const root = project();

    const result = await execute(["validate", "blocks/missing.bml"], root);

    expect(result.code).toBe(2);
    expect(result.lines).toEqual(["File not found: blocks/missing.bml"]);
  });

  it("validates the whole corpus with --all", async () => {
    const root = project();
    writeBlock(root, "com.example.bml.Brick");

    const result = await execute(["validate", "--all"], root);

    expect(result.code).toBe(0);
    expect(result.lines.at(-1)).toMatch(/^Validation succeeded\. Tested \d+ blocks, 0 with errors,/);
  });

  it("exits 1 when a source file has errors", async () => {
    const root = project();
    writeFileSync(
      join(root, "blocks/com/example/bml/Broken.bml"),
      `<?xml version="1.0"?>
<t:Broken xmlns="http://blockml.org/bml" xmlns:t="com.example.bml">
  <baseType>org.blockml.bml.DoesNotExist</baseType>
</t:Broken>
`,
    );

    const projectWide = await execute(["validate"], root);
    expect(projectWide.code).toBe(1);
    expect(projectWide.lines.at(-1)).toMatch(/^Validation failed\. Tested \d+ blocks?, 1 with errors,/);

    const oneFile = await execute(["validate", "blocks/com/example/bml/Broken.bml"], root);
    expect(oneFile.code).toBe(1);
    expect(oneFile.lines.at(-1)).toMatch(/^Validation failed\. Tested 1 block, 1 with errors,/);
  });

  it("prints exactly one ValidateReport with --json on exit 0, 1, and 2", async () => {
    const root = project();
    writeBlock(root, "com.example.bml.Brick");

    const ok = await execute(["validate", "--json"], root);
    expect(ok.code).toBe(0);
    expect(ok.json).toBe(true);
    expect(ok.lines).toHaveLength(1);
    expect(JSON.parse(ok.lines[0] ?? "")).toMatchObject({ success: true, blocksWithErrors: 0, diagnostics: [] });

    writeFileSync(
      join(root, "blocks/com/example/bml/Broken.bml"),
      `<?xml version="1.0"?>
<t:Broken xmlns="http://blockml.org/bml" xmlns:t="com.example.bml">
  <baseType>org.blockml.bml.DoesNotExist</baseType>
</t:Broken>
`,
    );
    const failed = await execute(["validate", "blocks/com/example/bml/Broken.bml", "--json"], root);
    expect(failed.code).toBe(1);
    const report = JSON.parse(failed.lines[0] ?? "") as ValidateReport;
    expect(report).toMatchObject({ success: false, blocksTested: 1, blocksWithErrors: 1 });
    expect(report.diagnostics[0]?.source.file).toBe(join(root, "blocks/com/example/bml/Broken.bml"));

    const misuse = await execute(["validate", "a.bml", "--all", "--json"], root);
    expect(misuse.code).toBe(2);
    expect(JSON.parse(misuse.lines[0] ?? "")).toMatchObject({
      success: false,
      diagnostics: [{ code: "BML_CLI_USAGE", origin: "cli", severity: "error" }],
    });
  });

  it("returns the same report from the exported validate without the CLI", () => {
    const root = project();
    writeBlock(root, "com.example.bml.Brick");

    expect(validate({ rootDir: root })).toMatchObject({ success: true, blocksTested: 2, blocksWithErrors: 0 });
    expect(validate({ rootDir: root, file: "blocks/missing.bml" })).toMatchObject({
      success: false,
      diagnostics: [{ code: "BML_CLI_FILE_NOT_FOUND", severity: "error" }],
    });
    expect(validate({ rootDir: emptyDir(), file: "x.bml", all: true }).diagnostics[0]?.code).toBe("BML_CLI_USAGE");
  });

  it("validates an empty directory with the default source folder", async () => {
    const root = emptyDir();

    const result = await execute(["validate"], root);

    expect(result.code).toBe(0);
    expect(result.lines.at(-1)).toBe(
      "Validation succeeded. Tested 0 blocks, 0 with errors, 0 warnings, 0 recommendations.",
    );
  });
});

function emptyDir(): string {
  const root = mkdtempSync(join(tmpdir(), "mb-validate-"));
  directories.push(root);
  return root;
}

function project(): string {
  const root = emptyDir();
  writeFileSync(
    join(root, "package.json"),
    `${JSON.stringify({ name: "fixture", blockml: { srcDir: "blocks" } }, null, 2)}\n`,
  );
  mkdirSync(join(root, "blocks/com/example/bml"), { recursive: true });
  writeFileSync(
    join(root, "blocks/com/example/bml/Library.bml"),
    `<?xml version="1.0"?>
<bml:Library xmlns="http://blockml.org/bml" xmlns:bml="org.blockml.bml">
  <is>Fixture library</is>
</bml:Library>
`,
  );
  return root;
}

function writeBlock(root: string, fqn: string): void {
  const parts = fqn.split(".");
  const name = parts[parts.length - 1] ?? "Block";
  const packageFqn = parts.slice(0, -1).join(".");
  const directory = join(root, "blocks", ...parts.slice(0, -1));
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(directory, `${name}.bml`),
    `<?xml version="1.0"?>
<t:${name} xmlns="http://blockml.org/bml"
  xmlns:core="org.blockml.bml.core"
  xmlns:t="${packageFqn}">
  <baseType>core:Block</baseType>
  <is>A fixture</is>
</t:${name}>
`,
  );
}
