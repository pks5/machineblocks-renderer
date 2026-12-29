import {
  GeometryEngineError,
  isAbortError,
  type GeometryEngineView,
} from "@machineblocks/geometry-engine";
import { encodeDefines } from "@machineblocks/scad-render-target/customizer";
import {
  mapDiagnosticPaths,
  toScadRenderError,
  type RenderRequest,
  type ScadFile,
  type ScadRenderer,
  type ScadValue,
} from "@machineblocks/scad-renderer";
import { createOpenScadWasmRenderer, type OpenScadWasmRendererOptions } from "@machineblocks/scad-renderer-wasm";
import {
  FONTS_CONFIG,
  RUNTIME_SCRIPT,
  RUNTIME_WASM,
  SHIPPED_FONT_FILES,
  VIRTUAL_FONTS_DIRECTORY,
  type OpenScadPayload,
} from "../engine.js";

/** Binary file contents as Uint8Array; webview messages may deliver them as other buffer types. */
export function receivedFiles(files: readonly { path: string; content: unknown }[]): ScadFile[] {
  return files.map(({ path, content }) => {
    if (typeof content === "string" || content instanceof Uint8Array) {
      return { path, content };
    }
    if (content instanceof ArrayBuffer) {
      return { path, content: new Uint8Array(content) };
    }
    if (ArrayBuffer.isView(content)) {
      return { path, content: new Uint8Array(content.buffer, content.byteOffset, content.byteLength) };
    }
    throw new Error(`Unsupported content of ${path}.`);
  });
}

function virtualFontPath(packagePath: string): string {
  return `${VIRTUAL_FONTS_DIRECTORY}/${packagePath.slice(packagePath.lastIndexOf("/") + 1)}`;
}

async function fetchBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to load ${url}: HTTP ${response.status}`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to load ${url}: HTTP ${response.status}`);
  }
  return response.text();
}

/** Shipped fonts.conf and Liberation Sans, loaded from the engine package base URL. */
export async function loadShippedFontFiles(baseUrl: string): Promise<ScadFile[]> {
  const configUrl = new URL(FONTS_CONFIG, baseUrl).href;
  const files: ScadFile[] = [{ path: virtualFontPath(FONTS_CONFIG), content: await fetchText(configUrl) }];
  for (const file of SHIPPED_FONT_FILES) {
    files.push({
      path: virtualFontPath(file),
      content: await fetchBytes(new URL(file, baseUrl).href),
    });
  }
  return files;
}

export function createOpenScadView(
  baseUrl: string,
  createRenderer: (options: OpenScadWasmRendererOptions) => ScadRenderer = createOpenScadWasmRenderer,
): GeometryEngineView {
  let renderer: ScadRenderer | undefined;
  let shippedFonts: Promise<ScadFile[]> | undefined;

  return {
    async render(request, options = {}) {
      const payload = request.payload as OpenScadPayload;
      const { collected, presetFile } = payload;
      if (!renderer) {
        shippedFonts ??= loadShippedFontFiles(baseUrl);
        const systemFonts = payload.fonts ? receivedFiles(payload.fonts) : [];
        renderer = createRenderer({
          scriptUrl: new URL(RUNTIME_SCRIPT, baseUrl).href,
          wasmUrl: new URL(RUNTIME_WASM, baseUrl).href,
          baseFiles: [...(await shippedFonts), ...systemFonts],
        });
      }
      const scadRequest: RenderRequest = {
        mainPath: collected.mainPath,
        source: collected.source,
        files: receivedFiles(collected.files),
      };
      if (presetFile !== undefined) {
        scadRequest.presetFile = presetFile;
      }
      if (request.presetName !== undefined) {
        scadRequest.presetName = request.presetName;
      }
      if (request.parameters !== undefined) {
        scadRequest.defines = request.parameters as Record<string, ScadValue>;
      }
      try {
        const result = await renderer.render(scadRequest, options.signal ? { signal: options.signal } : {});
        return {
          model: result.model,
          diagnostics: mapDiagnosticPaths(result.diagnostics, collected),
          elapsedMs: result.elapsedMs,
        };
      } catch (error) {
        if (isAbortError(error)) {
          throw error;
        }
        const failure = toScadRenderError(error);
        throw new GeometryEngineError(failure.message, mapDiagnosticPaths(failure.diagnostics, collected));
      }
    },

    encodeParameters(payload, values, options = {}) {
      const plan = (payload as OpenScadPayload).bindingPlan;
      if (!plan) {
        return { parameters: undefined, errors: [] };
      }
      const { defines, errors } = encodeDefines(
        plan,
        values,
        options.configProfile !== undefined ? { configProfile: options.configProfile } : {},
      );
      return {
        parameters: Object.keys(defines).length > 0 ? defines : undefined,
        errors: errors.map(({ source, property, message }) => ({ source, property, message })),
      };
    },

    dispose() {
      renderer?.dispose();
      renderer = undefined;
      shippedFonts = undefined;
    },
  };
}
