/** Short syntax printed on usage errors. Not the --help page. */
export const USAGE = `Usage: machineblocks validate [--all] [--json] [<file>]
       machineblocks compile <source-selector | file.bml> [--engine <id>] [--config-set <FQN>] [--out <dir>] [--json]
       machineblocks init <package-fqn> [--src dir] [--no-install]
       machineblocks update [--no-install]
       machineblocks --help`;
export const VALIDATE_USAGE = `Usage: machineblocks validate [--all] [--json] [<file>]
       machineblocks validate --help`;
export const COMPILE_USAGE = `Usage: machineblocks compile <source-selector | file.bml> [--engine <id>] [--config-set <FQN>] [--out <dir>] [--json]
       machineblocks compile --help`;
export const INIT_USAGE = `Usage: machineblocks init <package-fqn> [--src dir] [--no-install]
       machineblocks init --help`;
export const UPDATE_USAGE = `Usage: machineblocks update [--no-install]
       machineblocks update --help`;
/** Root help page. SSOT: com.machineblocks.bml.cli.documentation.Help */
export const HELP = `Usage: machineblocks <command> [options]
       machineblocks --help

machineblocks is the MachineBlocks host CLI.

It renders BML to OpenSCAD that matches the V3 SCAD library.
BML is the editable source of truth. Change BML first, then compile.
It is a convenience layer over target machineblocks-v3-scad: block selectors, batch runs, short flags.
compile --engine selects another geometry engine and with it another target.
npx blockml compile machineblocks-v3-scad <file> writes the same files for one block.

Invocation: npx machineblocks <command>
Requires Node.js 20 or newer.
A new project starts with npx @machineblocks/cli@latest init <package-fqn>.

Commands:
  validate    Parser + semantic check. Same project check as blockml validate.
              Does not write SCAD.
              machineblocks validate [--all] [--json] [<file>]
  compile     Render selected Block and Set types to SCAD under the output directory (default scad).
              machineblocks compile <source-selector | file.bml> [--engine <id>] [--config-set <FQN>] [--out <dir>] [--json]
  init        Scaffold a BlockML project, record the MachineBlocks profile,
              copy the core DefaultConfigSet as ConfigSet, copy the core demo bricks,
              and copy the core calibration templates.
              machineblocks init <package-fqn> [--src dir] [--no-install]
  update      Point @machineblocks/cli, @machineblocks/scad-render-target, @machineblocks/core,
              @machineblocks/scad-library, @blockml/cli, and @blockml/core at this CLI's versions.
              machineblocks update [--no-install]

Search, scan, inspect, graph, new, agents-md, and transform stay on blockml.
Exit codes: 0 success, 1 diagnostic errors, 2 usage or configuration error.
compile and validate --json print one BlockML report (CompileReport or ValidateReport) on stdout.
The same reports come from compile() and validate() of @machineblocks/cli.

Run \`machineblocks <command> --help\` for flags, defaults, output, and constraints.`;
/** Printed help. SSOT: com.machineblocks.bml.cli.documentation.ValidateCommand */
export const VALIDATE_HELP = `Usage: machineblocks validate [--all] [--json] [<file>]
       machineblocks validate --help

When: check the model after edits. Ordinary project work.

Default (no file, no --all): semantic-validate project sources only (package.json blockml.srcDir plus local packages/*). npm libraries stay on the registry for resolve.
--all: semantic-validate every document in the registry, including npm. Do not use --all as the default after every edit.
Single file: parse + compileBmlToBom against the full project registry.
file and --all together exit 2.

Does not register machineblocks-v3-scad. No output files written.
This host does not accept --src, --libraries, or --verbose.

Flags:
  --all         entire reachable corpus, including npm
  --json        print only the ValidateReport as JSON on stdout

Exit 0 on success; 1 on diagnostic errors; 2 on config or usage errors.
After diagnostics: Validation succeeded. or Validation failed. with block, error, warning, and recommendation counts.

Related: compile. Search, scan, inspect, and graph stay on blockml.`;
/** Printed help. SSOT: com.machineblocks.bml.cli.documentation.CompileCommand */
export const COMPILE_HELP = `Usage: machineblocks compile <source-selector | file.bml> [--engine <id>] [--config-set <FQN>] [--out <dir>] [--json]
       machineblocks compile --help

When: render selected Block and Set types to OpenSCAD. Change BML first, then recompile.

The geometry engine decides the compile target. The texts below describe the default
engine openscad-wasm with target machineblocks-v3-scad. Each written file equals
the output of npx blockml compile machineblocks-v3-scad <file> for that block.
The argument is a file path when it ends in .bml or contains / or \\.
Anything else is one BlockML type selector: an exact FQN, pkg.*, or pkg.**.
Quote tokens that contain * or ** so the shell does not expand them.
Resolution is scanTypes. This host does not define a second selector language.
Types whose baseType chain is neither com.machineblocks.bml.core.Block nor
com.machineblocks.bml.core.Set are skipped. A file must define such a block.

Output goes to --out, else package.json blockml.targets["machineblocks-v3-scad"].outputDir,
else scad. The path is the definition FQN unchanged:
com.example.bml.bricks.MyBrick becomes scad/com/example/bml/bricks/MyBrick.scad.
A closed BlockPresets(T) writes JSON at the FQN path of T with extension .json,
beside that block's .scad file, and the same JSON at the catalog's own FQN path.
An open T exits 1 (BML_PRESET_TARGET_OPEN). Nothing is written into the source folder.
Definitions of other packages that a written file uses, such as the ConfigSet of
@machineblocks/core, are compiled into the same output directory. Project
definitions it uses are not; select them as well.

Flags:
  --engine <id>        geometry engine whose compile target is used. Default
                       package.json machineblocks.engine, else openscad-wasm
                       (target machineblocks-v3-scad).
  --config-set <FQN>   ConfigSet used by geometry blocks and sets.
  --out <dir>          output directory for this run, relative to the project root.
  --json               print only the CompileReport as JSON on stdout.

Other options (mbLibPath, configSet, settingsFormat, outputDir) come from
package.json blockml.targets["machineblocks-v3-scad"].
A missing argument, an unknown flag, an unknown engine, or a selector scanTypes
rejects exits 2 (BML_CLI_USAGE).
A missing file exits 2 (BML_CLI_FILE_NOT_FOUND).
If no Block or Set remains, exit 1 (MB_SELECTOR_EMPTY) and the message names the selector or file.
When no ConfigSet is set and a block needs one, the target takes the first concrete
ConfigSet under the project source folder, ordered by relative path. Otherwise the
first concrete ConfigSet in @machineblocks/core. Abstract sets are skipped.
--config-set on a selection that includes a ConfigSet exits 1 (MB_CONFIG_SET_UNEXPECTED).
An FQN that is not a concrete ConfigSet exits 1 (MB_CONFIG_SET_UNKNOWN).
No concrete ConfigSet in the project or the core exits 1 (MB_CONFIG_SET_MISSING).
mbLibPath defaults to the installed @machineblocks/scad-library, otherwise to an
installed @machineblocks/core that still ships lib/block.scad (up to 3.0.2).
Without either, exit 1 (BML_MB_LIB_PATH_MISSING).

Exit 0 writes the SCAD or preset JSON files and each .map file the target returned.
The status line is Compilation succeeded. Wrote N file(s) to <outDir>/.
N counts every written file, including .map files.
One failure writes nothing. Collisions, illegal paths, and target errors exit 1:
  MB_TARGET_COLLISION — two selected blocks share an output path.
  MB_OUTPUT_ESCAPES_OUT — a resolved path is outside the output directory.
  MB_OUTPUT_OVERWRITES_BML — a resolved path is an existing .bml file.
  MB_EMPTY_BLOCK — a composite has nothing to render.
  MB_CONFIG_SET_UNEXPECTED — --config-set while the selection includes a ConfigSet.
  MB_CONFIG_SET_UNKNOWN — --config-set is not a concrete ConfigSet.
  MB_CONFIG_SET_MISSING — a geometry block or set needs a ConfigSet and none was found.
  BML_PRESET_TARGET_OPEN — a BlockPresets catalog leaves parameter T open.

--json prints one CompileReport (the blockml compile --json schema) and nothing else,
also on exit 1 and 2. Diagnostics carry an absolute source.file and an origin;
files carry absolutePath. On success, customizer holds the binding plan of each
compiled block file, keyed by its path in files.

Related: validate. Search, inspect, graph, and new stay on blockml.`;
/** Printed help. SSOT: com.machineblocks.bml.cli.documentation.InitCommand */
export const INIT_HELP = `Usage: machineblocks init <package-fqn> [--src dir] [--no-install]
       machineblocks init --help

When: turn a directory into a MachineBlocks project. Scaffolds a BlockML project,
then records the MachineBlocks profile, copies the core DefaultConfigSet as ConfigSet, copies
the core demo bricks, and copies the core calibration templates.

PACKAGE-FQN is a dotted package identifier (not …Library).
Generated SCAD follows the package path unchanged under scad/.
Does not spawn blockml init. Calls initProject from @blockml/cli with noInstall
true, then records the profile before npm install.

Preflight runs before any write and checks conditions. --no-install does not skip it.
A project is BlockML when package.json has a blockml key. Then AGENTS.md
stays, and agents-md generate overwrites it after npm install.
Otherwise an existing AGENTS.md is renamed to AGENTS.md.pre-blockml.
Does not overwrite existing BML files or CLAUDE.md.

The profile adds @machineblocks/core to dependencies, beside @blockml/core,
when that package is absent from dependencies and devDependencies. The range
is this host's dependency range for @machineblocks/core. An existing entry
stays put.
The profile adds @machineblocks/scad-library, the OpenSCAD library that
generated files use, to dependencies under the same rule.
The profile adds @machineblocks/cli to devDependencies when that package is
absent from dependencies and devDependencies. The range is the caret range of
this host. An existing dependencies entry stays put.
The profile adds @machineblocks/scad-render-target to devDependencies when that
package is absent from dependencies and devDependencies, so blockml compile
discovers target machineblocks-v3-scad. The range is this host's dependency
range for @machineblocks/scad-render-target. An existing entry stays put.
An existing @machineblocks/render-target entry is removed and replaced by
@machineblocks/scad-render-target in the same dependency field.
The project Library.bml gains com.machineblocks.bml.Library, and its
dependencies type becomes a list when it holds more than one library.
The project gains a config child package of PACKAGE-FQN. Init copies
DefaultConfigSet.bml from the template config package of
@machineblocks/core and writes it as ConfigSet.bml. The copied file
rewrites the core template config package identifier to PACKAGE-FQN.config and
renames the block from DefaultConfigSet to ConfigSet. Other package
identifiers stay. Init does not parse or regenerate the file, so later
changes to the core template become the starting content of the next
init. An existing ConfigSet.bml in the project config package stays put.
A missing core DefaultConfigSet.bml exits 1.
The project gains a bricks child package of PACKAGE-FQN. Init copies every
file from the template bricks package of @machineblocks/core,
including files added to that package later. It does not name the demo
files. Copied .bml files rewrite the core template bricks package identifier to
PACKAGE-FQN.bricks. Other package identifiers stay. An existing file in
the project bricks package stays put. A missing core bricks package
exits 1.
The project gains a calibration child package of PACKAGE-FQN. Init copies every
file from the template calibration package of @machineblocks/core,
including files added to that package later. It does not name the calibration
files. Copied .bml files rewrite the core template calibration package identifier to
PACKAGE-FQN.calibration. Other package identifiers stay, including the core
calibration package that those templates extend. An existing file in
the project calibration package stays put. A missing core template calibration
package exits 1.
CLAUDE.md (@AGENTS.md) is written when missing.

Runs npm install, then generates AGENTS.md, unless --no-install is passed.
--no-install skips npm install and AGENTS.md generation. It does not skip preflight.
AGENTS.md is overwritten when at least one section or rule is found.
When no AgentInstructions content is found, AGENTS.md is left unwritten.
The next-step line from the earlier initProject pass is dropped when install runs.
With --no-install and no AGENTS.md, that next step remains:
npm install && npx blockml agents-md generate.

Flags:
  --src dir       source directory (default blocks)
  --no-install    skip npm install and AGENTS.md generation

Exit codes match initProject: 0 success, 1 write, rename, or install failure,
2 usage, an invalid package FQN, or a failed preflight.

Run with npx @machineblocks/cli@latest init. Without @latest, npx runs the CLI
that the directory or a parent project already has installed.

Related: validate, compile, update. agents-md and new stay on blockml.`;
/** Printed help. SSOT: com.machineblocks.bml.cli.documentation.UpdateCommand */
export const UPDATE_HELP = `Usage: machineblocks update [--no-install]
       machineblocks update --help

When: point an existing BlockML project at the versions of this CLI.

Rewrites @machineblocks/cli, @machineblocks/scad-render-target, @machineblocks/core,
@machineblocks/scad-library, @blockml/cli, and @blockml/core in package.json,
then runs npm install.
A project is BlockML when package.json has a blockml key. Otherwise exit 2
and nothing is written.

@machineblocks/cli becomes ^<this CLI version>. @machineblocks/scad-render-target,
@machineblocks/core, @machineblocks/scad-library, @blockml/cli, and @blockml/core
become the ranges this CLI depends on. A missing @machineblocks/cli, @machineblocks/scad-render-target, or
@blockml/cli is added in devDependencies. A missing @machineblocks/core,
@machineblocks/scad-library, or @blockml/core is added in dependencies. An entry that
already lives in another dependency field is updated there. A specifier that
contains ":" (workspace:, file:, npm:, git, http, …) stays as authored.
An existing @machineblocks/render-target entry is removed and replaced by
@machineblocks/scad-render-target in the same dependency field.

Writes package.json only. BML files, AGENTS.md, and CLAUDE.md stay as they are.
--no-install skips npm install. Ranges that already match exit 0.
npm install still runs in that case unless --no-install.

Run with npx @machineblocks/cli@latest update so the invoked CLI is the version source.
Without @latest, npx runs the CLI the project already has, and nothing changes.

Related: init.`;
export function helpFor(topic) {
    switch (topic) {
        case "validate":
            return VALIDATE_HELP;
        case "compile":
            return COMPILE_HELP;
        case "init":
            return INIT_HELP;
        case "update":
            return UPDATE_HELP;
        default:
            return HELP;
    }
}
export function usageFor(topic) {
    switch (topic) {
        case "validate":
            return VALIDATE_USAGE;
        case "compile":
            return COMPILE_USAGE;
        case "init":
            return INIT_USAGE;
        case "update":
            return UPDATE_USAGE;
        default:
            return USAGE;
    }
}
//# sourceMappingURL=help.js.map