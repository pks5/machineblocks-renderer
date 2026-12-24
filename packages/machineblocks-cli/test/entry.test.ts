import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { execute } from "@machineblocks/cli";
import { HELP } from "../src/help.js";

const cli = join(dirname(fileURLToPath(import.meta.url)), "../src/cli.ts");
const built = join(dirname(fileURLToPath(import.meta.url)), "../dist/cli.js");

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
  process.exitCode = undefined;
});

describe("CLI entry", () => {
  it("re-exports execute from the package index", async () => {
    expect((await execute(["--help"], ".")).lines).toEqual([HELP]);
  });

  it("prints help and sets exit code 0 from the binary entry", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const argv = process.argv;
    process.argv = ["node", cli, "--help"];
    try {
      await import("../src/cli.js");
      expect(process.exitCode).toBe(0);
      expect(log.mock.calls.map((call) => call[0])).toEqual([HELP]);
    } finally {
      process.argv = argv;
    }
  });

  it("writes usage errors to stderr", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const argv = process.argv;
    process.argv = ["node", cli, "compile"];
    try {
      await import("../src/cli.js");
      expect(process.exitCode).toBe(2);
      expect(
        error.mock.calls.some((call) => String(call[0]).includes("compile requires a source selector or file.")),
      ).toBe(true);
    } finally {
      process.argv = argv;
    }
  });

  it("runs the built binary", () => {
    const result = spawnSync(process.execPath, [built, "--help"], { encoding: "utf8" });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("machineblocks is the MachineBlocks host CLI.");
  });

  it("prints one JSON document on stdout for a usage error with --json", () => {
    const result = spawnSync(process.execPath, [built, "compile", "--json"], { encoding: "utf8" });
    expect(result.status).toBe(2);
    expect(result.stderr).toBe("");
    const report = JSON.parse(result.stdout) as { success: boolean; diagnostics: Array<{ code: string }> };
    expect(report.success).toBe(false);
    expect(report.diagnostics.map((diagnostic) => diagnostic.code)).toEqual(["BML_CLI_USAGE"]);
  });
});
