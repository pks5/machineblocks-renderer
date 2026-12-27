/** A compile argument that ends in .bml or contains a path separator is a file, not a selector. */
export function isFileArgument(arg) {
    return /\.bml$/i.test(arg) || arg.includes("/") || arg.includes("\\");
}
export function parseArgs(argv) {
    if (argv.length === 0 || argv[0] === "--help" || argv[0] === "help") {
        return { command: "help" };
    }
    const [command, ...rest] = argv;
    if (command === "validate") {
        return parseValidate(rest);
    }
    if (command === "compile") {
        return parseCompile(rest);
    }
    if (command === "init") {
        return parseInit(rest);
    }
    if (command === "update") {
        return parseUpdate(rest);
    }
    return { command: "usage", message: `Unknown command: ${command ?? ""}` };
}
function parseValidate(args) {
    if (args.includes("--help")) {
        return { command: "help", topic: "validate" };
    }
    const json = args.includes("--json");
    const usage = (message) => ({ command: "usage", message, topic: "validate", json });
    let file;
    let all = false;
    for (const arg of args) {
        if (arg === "--all") {
            all = true;
            continue;
        }
        if (arg === "--json") {
            continue;
        }
        if (arg.startsWith("--")) {
            return usage(`Unknown option: ${arg}`);
        }
        if (file !== undefined) {
            return usage("validate accepts one file.");
        }
        file = arg;
    }
    if (file !== undefined && all) {
        return usage("Specify either <file> or --all, not both.");
    }
    return file === undefined ? { command: "validate", all, json } : { command: "validate", all, json, file };
}
function parseCompile(args) {
    if (args.includes("--help")) {
        return { command: "help", topic: "compile" };
    }
    const json = args.includes("--json");
    const usage = (message) => ({ command: "usage", message, topic: "compile", json });
    let source;
    let engine;
    let configSet;
    let out;
    for (let index = 0; index < args.length; index += 1) {
        const arg = args[index];
        if (arg === undefined || arg === "--json") {
            continue;
        }
        if (arg === "--engine" || arg === "--config-set" || arg === "--out") {
            const value = args[index + 1];
            if (value === undefined || value.startsWith("--")) {
                const noun = arg === "--engine" ? "geometry engine id" : arg === "--config-set" ? "ConfigSet FQN" : "directory";
                return usage(`${arg} requires a ${noun}.`);
            }
            if (arg === "--engine") {
                engine = value;
            }
            else if (arg === "--config-set") {
                configSet = value;
            }
            else {
                out = value;
            }
            index += 1;
            continue;
        }
        if (arg.startsWith("--")) {
            return usage(`Unknown option: ${arg}`);
        }
        if (source !== undefined) {
            return usage("compile accepts one source selector or file.");
        }
        source = arg;
    }
    if (source === undefined) {
        return usage("compile requires a source selector or file.");
    }
    const parsed = isFileArgument(source)
        ? { command: "compile", file: source, json }
        : { command: "compile", selector: source, json };
    if (engine !== undefined) {
        parsed.engine = engine;
    }
    if (configSet !== undefined) {
        parsed.configSet = configSet;
    }
    if (out !== undefined) {
        parsed.out = out;
    }
    return parsed;
}
function parseInit(args) {
    if (args.includes("--help")) {
        return { command: "help", topic: "init" };
    }
    let packageFqn;
    let srcDir;
    let noInstall = false;
    for (let index = 0; index < args.length; index += 1) {
        const arg = args[index];
        if (arg === undefined) {
            continue;
        }
        if (arg === "--no-install") {
            noInstall = true;
            continue;
        }
        if (arg === "--src") {
            const value = args[index + 1];
            if (value === undefined || value.startsWith("--")) {
                return { command: "usage", message: "--src requires a directory.", topic: "init" };
            }
            srcDir = value;
            index += 1;
            continue;
        }
        if (arg.startsWith("--")) {
            return { command: "usage", message: `Unknown option: ${arg}`, topic: "init" };
        }
        if (packageFqn !== undefined) {
            return { command: "usage", message: "init accepts one package FQN.", topic: "init" };
        }
        packageFqn = arg;
    }
    if (packageFqn === undefined) {
        return { command: "usage", message: "init requires a package FQN.", topic: "init" };
    }
    const parsed = { command: "init", packageFqn, noInstall };
    if (srcDir !== undefined) {
        parsed.srcDir = srcDir;
    }
    return parsed;
}
function parseUpdate(args) {
    if (args.includes("--help")) {
        return { command: "help", topic: "update" };
    }
    let noInstall = false;
    for (const arg of args) {
        if (arg === "--no-install") {
            noInstall = true;
            continue;
        }
        if (arg.startsWith("--")) {
            return { command: "usage", message: `Unknown option: ${arg}`, topic: "update" };
        }
        return { command: "usage", message: `Unexpected argument: ${arg}`, topic: "update" };
    }
    return { command: "update", noInstall };
}
//# sourceMappingURL=args.js.map