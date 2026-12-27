import { describe, expect, it, vi } from "vitest";
import { GeometryEngineError } from "@machineblocks/geometry-engine";
import type { BindingPlan } from "@machineblocks/scad-render-target/customizer";
import { ScadRenderError, type CollectedScad, type RenderRequest, type ScadRenderer } from "@machineblocks/scad-renderer";
import type { OpenScadPayload } from "../src/engine.js";
import { createOpenScadView, receivedFiles } from "../src/webview/view.js";

const collected: CollectedScad = {
  mainPath: "/project/scad/Brick.scad",
  source: "brick();",
  files: [{ path: "/project/lib/block.scad", content: "module brick() {}" }],
  realPaths: { "/project/scad/Brick.scad": "/ws/scad/Brick.scad", "/project/lib/block.scad": "/ws/lib/block.scad" },
  missing: [],
  unresolved: [],
};

const model = { positions: new Float32Array(9) };

function fakeRenderer(render: ScadRenderer["render"]) {
  const renderer = { render: vi.fn(render), dispose: vi.fn() } as unknown as ScadRenderer;
  const create = vi.fn(() => renderer);
  return { renderer, create };
}

/** Binding plan of Brick in ../mb-test2 as @machineblocks/cli 0.3.7 reports it. */
const brickPlan = {
  version: 1,
  block: "com.acme.bml.test.examples.Brick",
  path: "leaf",
  properties: [
    {
      name: "offset",
      status: "notEmitted",
      declaredBy: "com.machineblocks.bml.core.CompositeBlock",
      reason: "Inherited from com.machineblocks.bml.core.CompositeBlock.",
    },
    {
      name: "size",
      status: "bound",
      declaredBy: "com.acme.bml.test.examples.Brick",
      typeFqn: "com.machineblocks.bml.type.SizeXYZ",
      value: { x: 2, y: 4, z: 3 },
      feeds: ["size"],
      binding: {
        kind: "direct",
        variable: "size",
        codec: {
          kind: "scalar",
          type: "com.machineblocks.bml.type.SizeXYZ",
          shape: { kind: "vector", vectorFields: ["x", "y", "z"] },
        },
      },
      defaults: { size: [2, 4, 3] },
    },
    {
      name: "baseColor",
      status: "bound",
      declaredBy: "com.acme.bml.test.examples.Brick",
      typeFqn: "org.blockml.bml.type.Color",
      value: "#EAC645",
      feeds: ["baseColor"],
      binding: { kind: "direct", variable: "baseColor", codec: { kind: "scalar", type: "org.blockml.bml.type.Color", color: true } },
      defaults: { baseColor: "#EAC645" },
    },
  ],
  variables: [],
} as BindingPlan;

describe("OpenSCAD WASM view", () => {
  it("creates the renderer once, from the runtime under the base URL", async () => {
    const { renderer, create } = fakeRenderer(async () => ({ model, diagnostics: [], log: [], elapsedMs: 5 }));
    const view = createOpenScadView("vscode-resource://engine/", create);
    const payload: OpenScadPayload = { collected, presetFile: "{}" };
    const result = await view.render({ payload, presetName: "A", parameters: { size: [1, 1, 1] } });
    await view.render({ payload });
    expect(create).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledWith({
      scriptUrl: "vscode-resource://engine/runtime/openscad.js",
      wasmUrl: "vscode-resource://engine/runtime/openscad.wasm",
    });
    const request = vi.mocked(renderer.render).mock.calls[0]![0] as RenderRequest;
    expect(request).toMatchObject({
      mainPath: collected.mainPath,
      source: "brick();",
      presetFile: "{}",
      presetName: "A",
      defines: { size: [1, 1, 1] },
    });
    expect(result).toEqual({ model, diagnostics: [], elapsedMs: 5 });
    view.dispose();
    expect(renderer.dispose).toHaveBeenCalledOnce();
  });

  it("maps diagnostic paths to real files", async () => {
    const warning = { severity: "warning" as const, message: "w", file: "/project/lib/block.scad", line: 2 };
    const { create } = fakeRenderer(async () => ({ model, diagnostics: [warning], log: [], elapsedMs: 1 }));
    const result = await createOpenScadView("x:/", create).render({ payload: { collected } });
    expect(result.diagnostics).toEqual([{ ...warning, file: "/ws/lib/block.scad" }]);
  });

  it("rejects a failed render with mapped diagnostics and passes aborts through", async () => {
    const failure = new ScadRenderError("failed", [{ severity: "error", message: "e", file: "/project/scad/Brick.scad", line: 1 }]);
    const failing = createOpenScadView("x:/", fakeRenderer(async () => Promise.reject(failure)).create);
    const error = await failing.render({ payload: { collected } }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GeometryEngineError);
    expect((error as GeometryEngineError).diagnostics).toEqual([
      { severity: "error", message: "e", file: "/ws/scad/Brick.scad", line: 1 },
    ]);

    const abort = new DOMException("aborted", "AbortError");
    const aborted = createOpenScadView("x:/", fakeRenderer(async () => Promise.reject(abort)).create);
    await expect(aborted.render({ payload: { collected } })).rejects.toBe(abort);
  });

  it("encodes customizer values with the payload's binding plan", () => {
    const view = createOpenScadView("x:/", fakeRenderer(async () => Promise.reject(new Error())).create);
    const payload: OpenScadPayload = { collected, bindingPlan: brickPlan };
    expect(view.encodeParameters(payload, { size: { x: 4, y: 2, z: 1 }, baseColor: "#FF0000", offset: { x: 1 } })).toEqual({
      parameters: { size: [4, 2, 1], baseColor: "#FF0000" },
      errors: [],
    });
    expect(view.encodeParameters(payload, { size: { x: 1 } }).errors).toMatchObject([
      { source: "property", property: "size", message: "size: Struct is missing y." },
    ]);
    expect(view.encodeParameters(payload, {}, { configProfile: "standard" }).errors).toMatchObject([{ source: "config" }]);
    expect(view.encodeParameters(payload, {})).toEqual({ parameters: undefined, errors: [] });
    expect(view.encodeParameters({ collected }, { size: { x: 1, y: 1, z: 1 } })).toEqual({ parameters: undefined, errors: [] });
  });

  it("restores binary contents that arrive as other buffer types", () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const restored = receivedFiles([
      { path: "a", content: "text" },
      { path: "b", content: bytes.buffer },
      { path: "c", content: new DataView(bytes.buffer, 1, 2) },
    ]);
    expect(restored.map((file) => file.content)).toEqual(["text", bytes, new Uint8Array([2, 3])]);
    expect(() => receivedFiles([{ path: "d", content: 1 }])).toThrow("Unsupported content of d.");
  });
});
