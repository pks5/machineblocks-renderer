import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { execute } from "../src/execute.js";

const directories: string[] = [];

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("machineblocks validate", () => {
  it("validates one file against the project registry", () => {
    const root = project();
    writeBlock(root, "com.example.bml.Brick");

    const result = execute(["validate", "blocks/com/example/bml/Brick.bml"], root);

    expect(result.code).toBe(0);
    expect(result.lines.at(-1)).toBe("Validated 1 block(s).");
  });

  it("reports a missing file", () => {
    const root = project();

    const result = execute(["validate", "blocks/missing.bml"], root);

    expect(result.code).toBe(2);
    expect(result.lines).toEqual(["File not found: blocks/missing.bml"]);
  });

  it("validates the whole corpus with --all", () => {
    const root = project();
    writeBlock(root, "com.example.bml.Brick");

    const result = execute(["validate", "--all"], root);

    expect(result.code).toBe(0);
    expect(result.lines.at(-1)?.startsWith("Validated ")).toBe(true);
    expect(result.lines.at(-1)).not.toContain("with errors");
  });

  it("exits 1 when a source file has errors", () => {
    const root = project();
    writeFileSync(
      join(root, "blocks/com/example/bml/Broken.bml"),
      `<?xml version="1.0"?>
<t:Broken xmlns="http://blockml.org/bml" xmlns:t="com.example.bml">
  <baseType>org.blockml.bml.DoesNotExist</baseType>
</t:Broken>
`,
    );

    const projectWide = execute(["validate"], root);
    expect(projectWide.code).toBe(1);
    expect(projectWide.lines.at(-1)).toContain("with errors");

    const oneFile = execute(["validate", "blocks/com/example/bml/Broken.bml"], root);
    expect(oneFile.code).toBe(1);
    expect(oneFile.lines.at(-1)).toBe("Validated 1 block(s) with errors.");
  });

  it("validates an empty directory with the default source folder", () => {
    const root = emptyDir();

    const result = execute(["validate"], root);

    expect(result.code).toBe(0);
    expect(result.lines.at(-1)).toBe("Validated 0 block(s).");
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
