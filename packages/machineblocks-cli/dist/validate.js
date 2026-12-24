import { resolve } from "node:path";
import { loadConfig, validateProject } from "@blockml/cli";
import { CLI_INTERNAL_ERROR, cliError, errorMessage, packageJsonOf, stoppedValidate } from "./report.js";
/** validateProject of @blockml/cli. Never throws; an exception becomes BML_CLI_INTERNAL_ERROR. */
export function validate(options) {
    const rootDir = resolve(options.rootDir);
    try {
        loadConfig(rootDir);
    }
    catch (error) {
        return stoppedValidate([cliError(CLI_INTERNAL_ERROR, errorMessage(error), packageJsonOf(rootDir))]);
    }
    try {
        return validateProject({
            rootDir,
            ...(options.file !== undefined ? { file: options.file } : {}),
            ...(options.all === true ? { all: true } : {}),
        });
    }
    catch (error) {
        return stoppedValidate([cliError(CLI_INTERNAL_ERROR, errorMessage(error), rootDir)]);
    }
}
//# sourceMappingURL=validate.js.map