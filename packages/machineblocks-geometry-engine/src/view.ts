import type { MeshModel } from "@machineblocks/scad-renderer";
import type { EngineMessage } from "./messages.js";

/** Global the host page defines before it loads an engine's webview script. */
export const ENGINE_REGISTRY_GLOBAL = "machineblocksGeometryEngines";

export interface RenderGeometryRequest {
  payload: unknown;
  presetName?: string;
  /** Result of encodeParameters. */
  parameters?: unknown;
}

export interface RenderGeometryOptions {
  signal?: AbortSignal;
}

export interface RenderGeometryResult {
  model: MeshModel;
  /** Warnings and infos with real file paths. */
  diagnostics: EngineMessage[];
  elapsedMs: number;
}

export interface EncodeParametersOptions {
  configProfile?: string;
}

export interface ParameterError {
  source: "property" | "config";
  property: string;
  message: string;
}

export interface EncodedParameters {
  /** Undefined when nothing changes the rendering. */
  parameters: unknown;
  errors: ParameterError[];
}

export interface GeometryEngineView {
  render(request: RenderGeometryRequest, options?: RenderGeometryOptions): Promise<RenderGeometryResult>;
  encodeParameters(
    payload: unknown,
    values: Readonly<Record<string, unknown>>,
    options?: EncodeParametersOptions,
  ): EncodedParameters;
  dispose(): void;
}

export interface GeometryEngineViewOptions {
  /** URL of the engine package root, with a trailing slash. */
  baseUrl: string;
}

export type GeometryEngineViewFactory = (options: GeometryEngineViewOptions) => GeometryEngineView;

export interface GeometryEngineRegistry {
  register(id: string, factory: GeometryEngineViewFactory): void;
}

/** Called once by an engine's webview script. */
export function registerGeometryEngine(id: string, factory: GeometryEngineViewFactory): void {
  const registry = (globalThis as Record<string, unknown>)[ENGINE_REGISTRY_GLOBAL] as GeometryEngineRegistry | undefined;
  if (typeof registry?.register !== "function") {
    throw new Error(`The geometry engine ${id} must be loaded by a host page that defines ${ENGINE_REGISTRY_GLOBAL}.`);
  }
  registry.register(id, factory);
}

/** A failed render; diagnostics carry real file paths. */
export class GeometryEngineError extends Error {
  constructor(
    message: string,
    readonly diagnostics: EngineMessage[] = [],
  ) {
    super(message);
    this.name = "GeometryEngineError";
  }
}

export function isAbortError(error: unknown): boolean {
  return (error as { name?: unknown } | undefined)?.name === "AbortError";
}
