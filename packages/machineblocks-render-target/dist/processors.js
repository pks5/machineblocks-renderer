import { compositionChildren, hasDirectives } from "./composition.js";
import { renderConfigSetFile } from "./config-set.js";
import { buildCompositeFile } from "./composite.js";
import { DIRECTIVE_DEFERRED, EMPTY_BLOCK, LEAF_VALUE_UNSUPPORTED, MB_LIB_PATH_MISSING, MB_LIB_PATH_MESSAGE, PRESET_TARGET_OPEN, errorOutput, } from "./diagnostics.js";
import { buildLeafFile } from "./leaf.js";
import { pathForManifestation } from "./naming.js";
import { plannedOutputPath, presetTarget } from "./preset-target.js";
import { renderPresetFile } from "./presets.js";
import { renderSetFile } from "./set-file.js";
import { BLOCK_FQN, BLOCK_PRESETS_FQN, CONFIG_SET_FQN, NATIVE_BLOCK_FQN, SET_FQN } from "./version.js";
export class ScadSetProcessor {
    options;
    baseType = SET_FQN;
    constructor(options) {
        this.options = options;
    }
    process(block, engine, context) {
        return engine.compile(block, this, context);
    }
    compile(block, context) {
        if (!isDefinition(block)) {
            return errorOutput(LEAF_VALUE_UNSUPPORTED, "ScadSetProcessor compiles a block definition.", blockSource(block));
        }
        const mbLibPath = this.options.current.mbLibPath;
        if (!mbLibPath) {
            return errorOutput(MB_LIB_PATH_MISSING, MB_LIB_PATH_MESSAGE, blockSource(block));
        }
        if (hasDirectives(block)) {
            return errorOutput(DIRECTIVE_DEFERRED, "bml:each, bml:if, and bml:with are not expanded for a Set.", blockSource(block));
        }
        return renderSetFile(block, context.outputRelativePath, context.session.outputBasePath, mbLibPath, this.options.current.sourceRoot, context.session.typeRegistry, this.options.current.configSet);
    }
}
export class ScadConfigSetProcessor {
    options;
    baseType = CONFIG_SET_FQN;
    constructor(options) {
        this.options = options;
    }
    process(block, engine, context) {
        return engine.compile(block, this, context);
    }
    compile(block, context) {
        if (!isDefinition(block)) {
            return errorOutput(LEAF_VALUE_UNSUPPORTED, "ScadConfigSetProcessor compiles a block definition.", blockSource(block));
        }
        return renderConfigSetFile(block, context.outputRelativePath, context.session.typeRegistry);
    }
}
export class ScadBlockPresetsProcessor {
    options;
    baseType = BLOCK_PRESETS_FQN;
    constructor(options) {
        this.options = options;
    }
    process(block, engine, context) {
        return engine.compile(block, this, context);
    }
    compile(block, context) {
        if (!isDefinition(block)) {
            return errorOutput(LEAF_VALUE_UNSUPPORTED, "ScadBlockPresetsProcessor compiles a block definition.", blockSource(block));
        }
        const registry = context.session.typeRegistry;
        const target = presetTarget(block, registry);
        if (target.kind !== "closed") {
            return errorOutput(PRESET_TARGET_OPEN, `${block.type} leaves BlockPresets parameter T open.`, blockSource(block));
        }
        const output = plannedOutputPath(block, registry);
        if (!output.ok) {
            return errorOutput(output.code, output.message, blockSource(block));
        }
        return renderPresetFile(block, registry, [output.path, pathForManifestation(block.type, "json")], target.fqn);
    }
}
export class ScadBlockProcessor {
    options;
    baseType = BLOCK_FQN;
    constructor(options) {
        this.options = options;
    }
    process(block, engine, context) {
        return engine.compile(block, this, context);
    }
    compile(block, context) {
        if (!isDefinition(block)) {
            return errorOutput(LEAF_VALUE_UNSUPPORTED, "ScadBlockProcessor compiles a block definition.", blockSource(block));
        }
        const mbLibPath = this.options.current.mbLibPath;
        if (!mbLibPath) {
            return errorOutput(MB_LIB_PATH_MISSING, MB_LIB_PATH_MESSAGE, blockSource(block));
        }
        return buildBlockFile(block, context.outputRelativePath, context.session.outputBasePath, mbLibPath, context.session.typeRegistry, this.options.current.sourceRoot, this.options.current.configSet).output;
    }
}
/** The main file of a block on the block path, leaf or composite, with its customizer section data. */
export function buildBlockFile(block, outputRelativePath, outputBasePath, mbLibPath, registry, sourceRoot, configSet) {
    if (compositionChildren(block, "parts").length === 0) {
        return { output: errorOutput(EMPTY_BLOCK, "A block with no children has nothing to render.", blockSource(block)) };
    }
    const build = isLeafBlock(block) ? buildLeafFile : buildCompositeFile;
    return build(block, outputRelativePath, outputBasePath, mbLibPath, registry, sourceRoot, configSet);
}
/** Leaf path: no directives, no Sub-Blocks, and one NativeBlock child. */
export function isLeafBlock(block) {
    const parts = compositionChildren(block, "parts");
    const only = parts.length === 1 ? parts[0] : undefined;
    return (!hasDirectives(block) &&
        block.subBlocks.length === 0 &&
        only?.kind === "blockInstance" &&
        only.instance.typeFqn === NATIVE_BLOCK_FQN);
}
function isDefinition(block) {
    return "members" in block;
}
function blockSource(block) {
    return block.source ?? { file: "", line: 1, column: 1 };
}
//# sourceMappingURL=processors.js.map