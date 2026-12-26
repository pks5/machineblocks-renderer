import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ENGINE_REGISTRY_GLOBAL,
  GEOMETRY_ENGINE_API_VERSION,
  GeometryEngineError,
  isAbortError,
  readGeometryEngineManifest,
  registerGeometryEngine,
} from "@machineblocks/geometry-engine";

const manifest = {
  id: "openscad-wasm",
  displayName: "OpenSCAD WASM",
  apiVersion: GEOMETRY_ENGINE_API_VERSION,
  compileTarget: "machineblocks-v3-scad",
  host: "./dist/host.cjs",
  webview: "./dist/webview.js",
};

describe("readGeometryEngineManifest", () => {
  it("reads machineblocks.geometryEngine", () => {
    expect(readGeometryEngineManifest({ name: "e", machineblocks: { geometryEngine: { ...manifest, extra: 1 } } })).toEqual(
      manifest,
    );
  });

  it("names the package and the field that is missing or malformed", () => {
    expect(() => readGeometryEngineManifest({ name: "e" })).toThrow("e declares no machineblocks.geometryEngine.");
    expect(() => readGeometryEngineManifest(undefined)).toThrow("The package declares no");
    expect(() =>
      readGeometryEngineManifest({ name: "e", machineblocks: { geometryEngine: { ...manifest, host: "" } } }),
    ).toThrow("e: machineblocks.geometryEngine.host must be a non-empty string.");
    expect(() =>
      readGeometryEngineManifest({ name: "e", machineblocks: { geometryEngine: { ...manifest, apiVersion: "1" } } }),
    ).toThrow("apiVersion must be an integer");
  });
});

describe("registerGeometryEngine", () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>)[ENGINE_REGISTRY_GLOBAL];
  });

  it("registers with the registry of the host page", () => {
    const register = vi.fn();
    (globalThis as Record<string, unknown>)[ENGINE_REGISTRY_GLOBAL] = { register };
    const factory = vi.fn();
    registerGeometryEngine("openscad-wasm", factory);
    expect(register).toHaveBeenCalledWith("openscad-wasm", factory);
  });

  it("refuses to run outside a host page", () => {
    expect(() => registerGeometryEngine("openscad-wasm", vi.fn())).toThrow(ENGINE_REGISTRY_GLOBAL);
  });
});

describe("errors", () => {
  it("keeps diagnostics on render errors and recognizes aborts by name", () => {
    const error = new GeometryEngineError("failed", [{ severity: "error", message: "x" }]);
    expect(error.name).toBe("GeometryEngineError");
    expect(error.diagnostics).toHaveLength(1);
    expect(isAbortError(new DOMException("stop", "AbortError"))).toBe(true);
    expect(isAbortError(error)).toBe(false);
    expect(isAbortError(undefined)).toBe(false);
  });
});
