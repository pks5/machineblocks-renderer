import { defineConfig } from "vitest/config";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

// Workspace packages resolve to dist/ via their exports; point them at src/ so
// tests run against current sources and coverage is attributed to src/.
function workspaceSourceAliases(): { find: RegExp; replacement: string }[] {
  const aliases: { find: RegExp; replacement: string }[] = [];
  for (const dir of readdirSync("packages")) {
    const pkgPath = resolve("packages", dir, "package.json");
    if (!existsSync(pkgPath)) {
      continue;
    }
    const { name, exports } = JSON.parse(readFileSync(pkgPath, "utf8")) as {
      name: string;
      exports?: Record<string, unknown>;
    };
    if (!exports) {
      continue;
    }
    for (const subpath of Object.keys(exports)) {
      const entry = subpath === "." ? "index" : subpath.slice(2);
      const escaped = `${name}${subpath === "." ? "" : subpath.slice(1)}`.replace(/[/.]/g, "\\$&");
      aliases.push({
        find: new RegExp(`^${escaped}$`),
        replacement: resolve("packages", dir, "src", `${entry}.ts`),
      });
    }
  }
  return aliases;
}

export default defineConfig({
  resolve: {
    alias: workspaceSourceAliases(),
  },
  test: {
    include: ["packages/**/test/**/*.test.ts"],
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["packages/*/src/**/*.ts"],
      exclude: ["**/*.test.ts", "**/*.d.ts"],
      reporter: ["text-summary", "html", "json-summary"],
      reportsDirectory: "coverage",
      thresholds: {
        lines: 80,
        statements: 80,
        branches: 75,
        functions: 90,
      },
    },
  },
});
