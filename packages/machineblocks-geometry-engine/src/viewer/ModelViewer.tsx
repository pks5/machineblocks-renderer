import { forwardRef, useEffect, useImperativeHandle, useRef, type CSSProperties, type ReactNode } from "react";
import type { MeshModel } from "../mesh/model.js";
import { ViewerScene } from "./ViewerScene.js";

export interface ModelViewerProps {
  model?: MeshModel | null;
  /** Surface color for models without per-vertex colors. Default: `#f9d72c`. */
  color?: string;
  /** CSS color of the background. Transparent when omitted. */
  background?: string | null;
  /** Keep the camera when the model changes. Default: true. */
  preserveCamera?: boolean;
  className?: string;
  style?: CSSProperties;
  /** Rendered on top of the canvas, e.g. host-provided status indicators. */
  children?: ReactNode;
}

export interface ModelViewerHandle {
  /** Frames the current model from the default view direction. */
  resetCamera(): void;
  /** The model currently displayed. Shared with the view: do not modify it or transfer its buffers. */
  getModel(): MeshModel | null;
}

const containerStyle: CSSProperties = { position: "relative", width: "100%", height: "100%", overflow: "hidden" };
const canvasHostStyle: CSSProperties = { position: "absolute", inset: 0 };

export const ModelViewer = forwardRef<ModelViewerHandle, ModelViewerProps>(function ModelViewer(
  { model, color = "#f9d72c", background, preserveCamera = true, className, style, children },
  ref,
) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ViewerScene | null>(null);
  const preserveCameraRef = useRef(preserveCamera);
  preserveCameraRef.current = preserveCamera;
  const modelRef = useRef<MeshModel | null>(null);

  // Declared first so the scene exists when the effects below run on mount.
  useEffect(() => {
    const scene = new ViewerScene(hostRef.current!);
    sceneRef.current = scene;
    return () => {
      sceneRef.current = null;
      scene.dispose();
    };
  }, []);

  useEffect(() => {
    modelRef.current = model ?? null;
    sceneRef.current?.setModel(model, preserveCameraRef.current);
  }, [model]);

  useEffect(() => {
    sceneRef.current?.setColor(color);
  }, [color]);

  useEffect(() => {
    sceneRef.current?.setBackground(background);
  }, [background]);

  useImperativeHandle(
    ref,
    () => ({ resetCamera: () => sceneRef.current?.frame(), getModel: () => modelRef.current }),
    [],
  );

  return (
    <div className={className} style={{ ...containerStyle, ...style }}>
      <div ref={hostRef} style={canvasHostStyle} />
      {children}
    </div>
  );
});
