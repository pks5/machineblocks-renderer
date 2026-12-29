# MachineBlocks Renderer

Monorepo for the MachineBlocks domain library, for rendering MachineBlocks BML to OpenSCAD, and for the host CLI that makes that path usable.

This workspace authors six publishable packages that share one version:

| Package | Role |
|---|---|
| **[@machineblocks/core](packages/machineblocks-core)** | Domain library: NativeBlock, bricks, and examples. BML only, no OpenSCAD code. |
| **[@machineblocks/render](packages/machineblocks-render)** | Shared compile helpers for every MachineBlocks render target: dispatch, ConfigSet lookup, FQN paths, and output checks. Not a BlockML target. |
| **[@machineblocks/scad-render-target](packages/machineblocks-scad-render-target)** | Regular BlockML compiler target `machineblocks-v3-scad`, discovered by `blockml compile`. Renders `.bml` to MachineBlocks V3 `.scad` that calls `@machineblocks/scad-library`. |
| **[@machineblocks/cli](packages/machineblocks-cli)** | Convenience layer over the target: block selectors, batch runs, short flags. Writes the same files as `blockml compile machineblocks-v3-scad`. |
| **[@machineblocks/geometry-engine](packages/machineblocks-geometry-engine)** | Contract for geometry engines: manifest, host and webview interfaces, mesh type, STL/3MF export, viewer. No OpenSCAD dependency. |
| **[@machineblocks/geometry-engine-openscad-wasm](packages/machineblocks-geometry-engine-openscad-wasm)** | Reference engine `openscad-wasm`. Renders the `machineblocks-v3-scad` output with OpenSCAD WebAssembly. |

BML is the source of truth. The domain library lives in `@machineblocks/core`. The OpenSCAD library is its own package, `@machineblocks/scad-library`, in its own repository (`machineblocks`, branch `V3-Alpha`) with its own version. It has no dependency on this repo and can be developed directly in OpenSCAD.

This workspace links it as `file:../machineblocks`, so both repositories must be checked out side by side. `npm run scad:examples` regenerates the example `.scad` files in that checkout from the BML of `@machineblocks/core`; `SCAD_OUT` selects another directory. The BlockML toolchain, including `@blockml/block-render-engine`, stays in `@blockml/*` and shares one version.

## Documentation (SSOT)

| | |
|---|---|
| **Library** | [`blocks/com/machineblocks/bml/renderer/workspace/Library.bml`](blocks/com/machineblocks/bml/renderer/workspace/Library.bml) |
| **FQN** | `com.machineblocks.bml.renderer.workspace.Library` |

Read the library `README`, then `documentation.Introduction`. Package contracts live under `packages/*/blocks/`. This workspace library links workspace to packages only.

## Repository layout

```text
blocks/                              Workspace BML library (monorepo hub)
packages/machineblocks-core          @machineblocks/core
packages/machineblocks-render        @machineblocks/render
packages/machineblocks-scad-render-target @machineblocks/scad-render-target
packages/machineblocks-cli           @machineblocks/cli
packages/machineblocks-geometry-engine                @machineblocks/geometry-engine
packages/machineblocks-geometry-engine-openscad-wasm  @machineblocks/geometry-engine-openscad-wasm
```

## CLI

Requires Node.js ≥ 20.

```bash
npm install
npx blockml validate
```

| Script | Command |
|--------|---------|
| `npm run validate` | `blockml validate` |
| `npm run search:index` | `blockml search index` |
| `npm run scad:examples` | Compile the core bricks and examples into `../machineblocks/scad` |

`npx blockml` is the toolchain CLI used to check these libraries. The MachineBlocks user commands are `machineblocks init <package-fqn>`, `machineblocks update`, and `machineblocks compile <source-selector | file.bml>`. Compile writes selected blocks to SCAD under the output directory, `scad` by default. How to stand up that command in another Node project is the next section.

Toolchain: `@blockml/cli` ^0.9.27, with the other `@blockml/*` 0.9 packages at ^0.9.27, including `@blockml/block-render-engine`. `@blockml/core` ^1.4.7. Domain library: `@machineblocks/core`, versioned with the other packages in this repo.

## Use the renderer in another project

Node.js 20 or newer. One command turns a Node project into a BlockML project that can render `.bml` to MachineBlocks V3 `.scad`, with `machineblocks compile` or with `blockml compile machineblocks-v3-scad`.

`@machineblocks/cli`, `@machineblocks/scad-render-target`, `@blockml/block-render-engine`, `@blockml/cli`, `@blockml/core`, `@machineblocks/core`, and `@machineblocks/scad-library` all come from npm.

### 1. Initialize with `machineblocks init`

From the project directory. The package FQN is a dotted package identifier, and the last segment is a package name (`Library` is reserved). Any package name works. Generated SCAD follows the package path unchanged under `scad/`.

```bash
npx @machineblocks/cli@latest init com.example.bml
```

Keep `@latest`: without it, npx runs a CLI that the directory or a parent project already has installed, and that CLI records its own older versions.

`init` calls the universal BlockML scaffold, then records the MachineBlocks profile. It writes or merges `package.json`: a `blockml.library` pointer, dependencies `@blockml/core`, `@machineblocks/core`, and `@machineblocks/scad-library`, and devDependencies `@blockml/cli`, `@machineblocks/cli`, and `@machineblocks/scad-render-target`. It writes `blocks/<package path>/Library.bml` depending on `org.blockml.bml.Library` and `com.machineblocks.bml.Library`, plus `README.bml`. It copies `DefaultConfigSet.bml` from the `template.config` package of `@machineblocks/core` into `blocks/<package path>/config/ConfigSet.bml` when that file is absent, rewriting that core template config package to `<package-fqn>.config` and renaming the block from `DefaultConfigSet` to `ConfigSet`. The initializer does not parse or regenerate that file, so later changes to the core template become the starting content of the next init. It copies every file from the `template.bricks` package of `@machineblocks/core` into `blocks/<package path>/bricks/`, rewriting that core template bricks package to `<package-fqn>.bricks`. The initializer does not name those demo files, so later changes in the core template bricks package are copied on the next init of a new project. It copies every file from the `template.calibration` package of `@machineblocks/core` into `blocks/<package path>/calibration/`, rewriting that core template calibration package to `<package-fqn>.calibration`. Those templates extend the core calibration blocks, so the project can compile them without copying the core definitions. `CLAUDE.md` is written when missing. Preflight runs before any write. A project that already has a `blockml` key in `package.json` keeps `AGENTS.md`, and generation overwrites it after `npm install`. Otherwise an existing `AGENTS.md` is renamed to `AGENTS.md.pre-blockml`. By default it then runs `npm install` and generates `AGENTS.md` the same way `blockml init` does. The profile is recorded before `npm install`. Existing BML files and `CLAUDE.md` stay in place. A second run adds only what is missing and regenerates `AGENTS.md`. `--src <dir>` changes the source directory (default `blocks`). `--no-install` skips `npm install` and `AGENTS.md` generation and does not skip preflight.

| Package | Role |
|---|---|
| `@blockml/core` | Language library. Recorded as a dependency. |
| `@blockml/cli` | The `blockml` command. Recorded as a devDependency. |
| `@machineblocks/cli` | The `machineblocks` command. Recorded as a devDependency. |
| `@machineblocks/scad-render-target` | Compiler target `machineblocks-v3-scad`. Recorded as a devDependency so that `blockml compile` discovers it. |
| `@machineblocks/core` | Domain types in BML. Recorded as a dependency, beside `@blockml/core`. The render target peers this package, so the project selects the installed version. |
| `@machineblocks/scad-library` | OpenSCAD library that generated files call. Default `mbLibPath`. Recorded as a dependency. The render target peers this package too. |
| `@blockml/block-render-engine` | Engine the SCAD target runs on. Installed with the render target. |

`@machineblocks/cli` depends on `@machineblocks/scad-render-target` and `@machineblocks/core` at the shared package version, and on `@machineblocks/scad-library` at that library's own version. `@machineblocks/scad-render-target` depends on `@blockml/block-render-engine` ^0.9.27 and peers `@machineblocks/core` and `@machineblocks/scad-library`. The project dependencies select both versions.

On a project that `blockml init` already created, `npx machineblocks init com.example.bml` adds the missing dependencies, the library dependency, the copied `ConfigSet.bml` when absent, any missing demo bricks, and any missing calibration templates. Other BML files and `CLAUDE.md` stay. `AGENTS.md` is regenerated. If `@machineblocks/cli`, `@machineblocks/scad-render-target`, `@machineblocks/core`, or `@machineblocks/scad-library` is already listed, that entry stays where it is.

### Update an existing project

`update` points the project at the versions of the CLI you invoke. It rewrites `@machineblocks/cli`, `@machineblocks/scad-render-target`, `@machineblocks/core`, `@machineblocks/scad-library`, `@blockml/cli`, and `@blockml/core` in `package.json`, then runs `npm install`. An existing `@machineblocks/render-target` entry is removed and replaced by `@machineblocks/scad-render-target`. It does not change BML files, `AGENTS.md`, or `CLAUDE.md`.

```bash
npx @machineblocks/cli@latest update
```

Without `@latest`, npx runs the CLI the project already has, and nothing changes. If `validate` then reports `BML_CARDINALITY_VIOLATION` for `dependencies` in `Library.bml`, run `npx machineblocks init <package-fqn>` once: `init` before 3.0.4 wrote a type that allows only one library.

`@machineblocks/cli` becomes the caret range of that CLI. The other five become the ranges that CLI depends on. A missing `@machineblocks/cli`, `@machineblocks/scad-render-target`, or `@blockml/cli` is added in devDependencies, a missing `@machineblocks/core`, `@machineblocks/scad-library`, or `@blockml/core` in dependencies. An entry that already lives in another dependency field is updated there. A specifier that contains `:` (`workspace:`, `file:`, `npm:`, git, http) stays as authored. `--no-install` skips `npm install`. A directory whose `package.json` has no `blockml` key exits 2 and writes nothing.

Check the project:

```bash
npx blockml validate
npx machineblocks --help
```

### 2. Use `machineblocks`

`validate` checks the project. `compile` renders selected Block and Set types to `.scad` under the output directory (default `scad`), each with a sibling `.map` source map, plus preset JSON for `BlockPresets` catalogs. Nothing is written into the source folder.

```bash
npx machineblocks validate
npx machineblocks validate blocks/com/example/bml/bricks/MyBrick.bml
npx machineblocks validate --all

npx machineblocks compile com.example.bml.bricks.MyBrick
npx machineblocks compile "com.example.bml.*"
npx machineblocks compile "com.example.bml.**"
npx machineblocks compile "com.example.bml.**" --out build/scad
npx machineblocks compile blocks/com/example/bml/bricks/MyBrick.bml
npx machineblocks compile "com.example.bml.**" --json
```

The argument of `compile` is a file path when it ends in `.bml` or contains `/` or `\`. Anything else is one BlockML type selector: an exact FQN, a package selector ending in `.*`, or a recursive selector ending in `.**`. Quote selectors with `*` so the shell does not expand them. A file must define a Block or a Set of the project. The output path is the definition FQN unchanged: `com.example.bml.bricks.MyBrick` becomes `scad/com/example/bml/bricks/MyBrick.scad`, with module `mb__com__example__bml__bricks__MyBrick`.

`compile` is a convenience layer over the target. For one block, the generic BlockML command writes the same files:

```bash
npx blockml compile machineblocks-v3-scad blocks/com/example/bml/bricks/MyBrick.bml
```

Flags: `--engine <id>` picks the geometry engine, `--config-set <FQN>` picks the ConfigSet for geometry blocks and sets. `--out <dir>` sets the output directory for one run, relative to the project root.

Exit 0 is success, 1 is diagnostics, 2 is usage or configuration. One failure writes nothing. Diagnostics print as in `blockml compile`, followed by `Compilation succeeded. Wrote N file(s) to <outDir>/` or `Compilation failed …`. The message names the code, for example `MB_SELECTOR_EMPTY` when the selector matches no Block or Set, `MB_EMPTY_BLOCK` when a composite has nothing to render, `MB_TARGET_COLLISION` when two selected blocks share an output path, `MB_OUTPUT_ESCAPES_OUT` when a path leaves the output directory, and `BML_MB_LIB_PATH_MISSING` when no SCAD library is found.

`--json` on `compile` and `validate` prints exactly one JSON document on stdout, also on exit 1 and 2: the `CompileReport` or `ValidateReport` of `@blockml/cli`, the schema of `blockml compile --json` and `blockml validate --json`. Diagnostics carry `code`, `severity`, `message`, `origin`, and an absolute `source.file`; written files carry `absolutePath`.

Editors and scripts can call the same functions without a process:

```ts
import { compile, validate } from "@machineblocks/cli";

const report = await compile({ rootDir, file: "blocks/com/example/bml/bricks/MyBrick.bml", write: true });
const check = validate({ rootDir, file: "blocks/com/example/bml/bricks/MyBrick.bml" });
```

`compile` takes exactly one of `selector` and `file`, plus optional `engine`, `configSet`, `out`, and `write` (default `false`: nothing is written and `files` carry `content`). Neither function throws for usage, configuration, or model errors; those become diagnostics. Codes and exit codes: `com.machineblocks.bml.cli.documentation.ProgrammaticApi`.

`compile` returns a `MachineBlocksCompileReport`, which is a `CompileReport` plus `customizer` on success. `customizer` holds the binding plan of each compiled block file, keyed by its path in `files`, and `--json` prints it too. The plan tells an editor which top-level SCAD variable each BML property sets. `encodeDefines(plan, values)` from the browser-safe export `@machineblocks/scad-render-target/customizer` turns changed BML values into OpenSCAD `-D` defines:

```ts
import { encodeDefines } from "@machineblocks/scad-render-target/customizer";

const plan = report.customizer?.["com/example/bml/bricks/MyBrick.scad"];
if (plan) {
  const { defines, ignored, errors } = encodeDefines(plan, { size: { x: 4, y: 2, z: 3 } }); // defines: { size: [4, 2, 3] }
}
```

`plan.config` lists the ConfigSet the compile resolved, its profiles (`id`, `name`), and `defaultProfile`. `encodeDefines(plan, values, { configProfile: "standard" })` selects a profile; an id the plan does not list becomes an error with `source: "config"`.

Model: `com.machineblocks.bml.target.scad.documentation.CustomizerBindings`.

Search, inspect, graph, and `new` stay on `blockml`. A new block can use a MachineBlocks base type:

```bash
npx blockml new com.example.bml.bricks.MyBrick \
  --baseType com.machineblocks.bml.core.CompositeBlock \
  --is "Example brick"
```

### Configuration

Configuration lives in `package.json` under `blockml`. `blockml.config.json` is not read.

- `blockml.srcDir`: project BML sources, default `blocks`. Never an output root.
- `blockml.extraLibraries`: extra `Library.bml` seeds.
- `machineblocks.engine` (beside `blockml`): id of the geometry engine, default `openscad-wasm`. `--engine` overrides it for one run. The engine's manifest names the compile target; `openscad-wasm` uses `machineblocks-v3-scad`. Other engines and their BlockML targets are found in the project's dependencies. `blockml compile` does not read this key.
- `blockml.targets["machineblocks-v3-scad"]`: target options, passed flat to the target by both CLIs.
  - `outputDir`: output directory relative to the project root, default `scad`.
  - `mbLibPath`: directory that holds `lib/block.scad`. A relative value resolves against the project root. Default: the installed `@machineblocks/scad-library`. An installed `@machineblocks/core` up to 3.0.2, which still contains `lib/block.scad`, is accepted when the library package is missing.
  - `configSet`: ConfigSet FQN. Without it, the target takes the first concrete ConfigSet in the project source folder, then in `@machineblocks/core`.
  - `settingsFormat`: `pseudo-map` (default).

```json
"blockml": {
  "library": "./blocks/com/example/bml/Library.bml",
  "targets": {
    "machineblocks-v3-scad": { "outputDir": "scad", "mbLibPath": "../machineblocks" }
  }
}
```

Definitions from other packages that a selected block uses, for example a ConfigSet or a brick from `@machineblocks/core`, are compiled into the same output directory. `use` paths always stay inside that directory, apart from the ones into the SCAD library.

## License

[Apache-2.0](LICENSE)
