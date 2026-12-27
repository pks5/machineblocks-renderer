import { type CSSProperties, type ReactNode } from "react";
import type { MeshModel } from "../mesh/model.js";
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
export declare const ModelViewer: import("react").ForwardRefExoticComponent<ModelViewerProps & import("react").RefAttributes<ModelViewerHandle>>;
//# sourceMappingURL=ModelViewer.d.ts.map