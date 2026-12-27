# MachineBlocks Core

This package is `@machineblocks/core`: the MachineBlocks BML core. It contains no OpenSCAD code. It lives in the MachineBlocks monorepo beside `@machineblocks/render`, `@machineblocks/scad-render-target`, and `@machineblocks/cli`. These packages share one version.

A project of your own starts from the [V3 Alpha guide](https://machineblocks.com/v3-alpha). This package is the place to change the core. The OpenSCAD library is `@machineblocks/scad-library`, in its own repository, [machineblocks](https://github.com/pks5/machineblocks).

## Create a project

The [V3 Alpha guide](https://machineblocks.com/v3-alpha) is the setup for designing bricks: a coding agent, Node.js, and an OpenSCAD development snapshot. In an empty folder, initialize a project with a fully qualified name. The name reverses a domain and includes a `bml` segment. `com.acme.bml.test` is only an example:

```bash
npx @machineblocks/cli@latest init com.acme.bml.test
```

Open that folder in the agent and describe the brick. The agent writes the BlockML file, and the MachineBlocks compiler renders the matching OpenSCAD file. Working in this monorepo is separate from that setup.

## What this package contains

MachineBlocks authors bricks in BML. A compiler renders BML to a target, and OpenSCAD is the reference target: OpenSCAD Desktop turns the generated files into STL or 3MF.

This package holds the **BML core** in `blocks/com/machineblocks/bml`: types, native parameters, documentation, and example bricks. BML is the source of truth.

The OpenSCAD side is separate. `@machineblocks/scad-render-target` turns BML into `.scad` files, and those files call `mb_block()` from `@machineblocks/scad-library`. A further renderer would bring its own target and library beside them. Work here to change the BML core or to add example bricks beside it.

## Compile BML to OpenSCAD

Examples in this package are BML files. The MachineBlocks CLI renders them. Node.js 20 or newer is required. From the monorepo root:

```bash
npm install
npx machineblocks validate
npx machineblocks compile com.machineblocks.bml.examples.Connector
```

`validate` checks the model. `compile` renders selected Block and Set types to OpenSCAD under the output directory, using the `machineblocks-v3-scad` target.

A package selector compiles every Block and Set in that package. Quote `*` so the shell leaves it alone:

```bash
npx machineblocks compile "com.machineblocks.bml.examples.*"
```

Search and inspection stay on `npx blockml`.

## License

[Apache License 2.0](LICENSE)
