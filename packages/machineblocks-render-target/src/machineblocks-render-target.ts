import type { BomDocument } from "@blockml/bom";
import type { CompileRequest, CompileScopeKind, RenderContext, RenderOutput, RenderTarget } from "@blockml/compiler";
import type { BlockProcessor, RenderEngine } from "@blockml/block-render-engine";
import { needsConfigSet, requireConfigSet, resolveConfigSet } from "./config-set.js";
import { selectProcessor, type DispatchTarget } from "./dispatch.js";
import {
  MB_LIB_PATH_MESSAGE,
  MB_LIB_PATH_MISSING,
  NO_TARGET,
  RENDER_DOCUMENT_NOT_FOUND,
  SETTINGS_FORMAT_UNSUPPORTED,
  errorOutput,
} from "./diagnostics.js";
import { pathForManifestation } from "./naming.js";
import { readTargetOptions } from "./options.js";
import { checkOutputPath } from "./output-checks.js";
import { ScadBlockPresetsProcessor, ScadBlockProcessor, ScadConfigSetProcessor, ScadSetProcessor, type OptionSlot } from "./processors.js";
import { resolveMbLibPath, sourceRootFor } from "./project.js";
import { TARGET_NAME } from "./version.js";

export class MachineBlocksRenderTarget implements RenderTarget, DispatchTarget {
  readonly name = TARGET_NAME;
  readonly accepts: CompileScopeKind[] = ["document"];
  readonly engine: RenderEngine;
  readonly processors: BlockProcessor[];
  readonly delegates: DispatchTarget[] = [];
  private readonly options: OptionSlot = { current: {} };

  constructor(engine: RenderEngine) {
    this.engine = engine;
    this.processors = [
      new ScadSetProcessor(this.options),
      new ScadConfigSetProcessor(this.options),
      new ScadBlockPresetsProcessor(this.options),
      new ScadBlockProcessor(this.options),
    ];
  }

  render(request: CompileRequest, ctx: RenderContext): RenderOutput {
    const options = readTargetOptions(request.targetOptions);
    if (options.settingsFormat !== undefined && options.settingsFormat !== "pseudo-map") {
      return errorOutput(
        SETTINGS_FORMAT_UNSUPPORTED,
        `settingsFormat ${options.settingsFormat} is not emitted in this slice.`,
        sourceOf(ctx),
      );
    }
    const mbLibPath = resolveMbLibPath(options.mbLibPath, ctx.session.rootDir);
    if (!mbLibPath) {
      return errorOutput(MB_LIB_PATH_MISSING, MB_LIB_PATH_MESSAGE, sourceOf(ctx));
    }

    const registry = ctx.session.typeRegistry;
    const document = findDocument(registry, ctx.session.sourceFilePath);
    if (!document) {
      return errorOutput(
        RENDER_DOCUMENT_NOT_FOUND,
        `No document for ${ctx.session.sourceFilePath}.`,
        sourceOf(ctx),
      );
    }

    const processor = selectProcessor(document.block, registry, this);
    if (!processor) {
      return errorOutput(
        NO_TARGET,
        `No processor for ${document.block.type}.`,
        document.block.source ?? sourceOf(ctx),
      );
    }

    const sourceRoot = sourceRootFor(document.source.filePath, document.block.type);
    let configSet: string | undefined;
    if (needsConfigSet(document.block, registry)) {
      const resolved =
        options.configSet !== undefined
          ? requireConfigSet(registry, options.configSet)
          : resolveConfigSet(registry, sourceRoot ?? "");
      if (!resolved.ok) {
        return errorOutput(resolved.code, resolved.message, document.block.source ?? sourceOf(ctx));
      }
      configSet = resolved.fqn;
    }

    this.options.current = {
      mbLibPath,
      ...(configSet === undefined ? {} : { configSet }),
      ...(sourceRoot === undefined ? {} : { sourceRoot }),
    };
    const blockContext = ctx.child({
      blockFqn: document.block.type,
      outputRelativePath: pathForManifestation(document.block.type, "scad"),
    });
    const output = processor.process(document.block, this.engine, blockContext);
    for (const file of output.files) {
      const checked = checkOutputPath(ctx.session.outputBasePath, file.path);
      if (!checked.ok) {
        return errorOutput(checked.code, checked.message, document.block.source ?? sourceOf(ctx));
      }
    }
    return output;
  }
}

function findDocument(
  registry: RenderContext["session"]["typeRegistry"],
  sourceFilePath: string,
): BomDocument | undefined {
  for (const fqn of registry.keys()) {
    const document = registry.get(fqn);
    if (document?.source.filePath === sourceFilePath) {
      return document;
    }
  }
  return undefined;
}

function sourceOf(ctx: RenderContext): { file: string; line: number; column: number } {
  return { file: ctx.session.sourceFilePath, line: 1, column: 1 };
}
