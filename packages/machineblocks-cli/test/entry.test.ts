import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { execute } from "@machineblocks/cli";
import { HELP } from "../src/help.js";

const cli = join(dirname(fileURLToPath(import.meta.url)), "../src/cli.ts");

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

describe("CLI entry", () => {
  it("re-exports execute from the package index", () => {
    expect(execute(["--help"], ".").lines).toEqual([HELP]);
  });

  it("prints help and exits 0 from the binary entry", async () => {
    const exit = vi.spyOn(process, "exit").mockImplementation((() => undefined) as typeof process.exit);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const argv = process.argv;
    process.argv = ["node", cli, "--help"];
    try {
      await import("../src/cli.js");
      expect(exit).toHaveBeenCalledWith(0);
      expect(log.mock.calls.map((call) => call[0])).toEqual([HELP]);
    } finally {
      process.argv = argv;
    }
  });

  it("writes usage errors to stderr", async () => {
    const exit = vi.spyOn(process, "exit").mockImplementation((() => undefined) as typeof process.exit);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const argv = process.argv;
    process.argv = ["node", cli, "compile"];
    try {
      await import("../src/cli.js");
      expect(exit).toHaveBeenCalledWith(2);
      expect(error.mock.calls.some((call) => String(call[0]).includes("compile requires a source selector."))).toBe(
        true,
      );
    } finally {
      process.argv = argv;
    }
  });

  it("runs the built binary", () => {
    const built = join(dirname(fileURLToPath(import.meta.url)), "../dist/cli.js");
    const result = spawnSync(process.execPath, [built, "--help"], { encoding: "utf8" });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("machineblocks is the MachineBlocks host CLI.");
  });
});
