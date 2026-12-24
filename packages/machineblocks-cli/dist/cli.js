#!/usr/bin/env node
import { execute } from "./execute.js";
const result = await execute(process.argv.slice(2), process.cwd());
if (result.json) {
    process.stdout.write(`${result.lines.join("\n")}\n`);
}
else {
    const write = result.code === 0 ? console.log : console.error;
    for (const line of result.lines) {
        write(line);
    }
}
process.exitCode = result.code;
//# sourceMappingURL=cli.js.map