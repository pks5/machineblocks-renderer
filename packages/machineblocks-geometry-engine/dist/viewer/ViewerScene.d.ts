import type { MeshModel } from "../mesh/model.js";
/** Imperative three.js scene behind `ModelViewer`. One instance owns one WebGL context. */
export declare class ViewerScene {
    private readonly container;
    private readonly renderer;
    private readonly scene;
    private readonly camera;
    private readonly controls;
    private readonly material;
    private readonly resizeObserver;
    private mesh;
    private surfaceColor;
    private framed;
    private frameRequest;
    constructor(container: HTMLElement);
    setModel(model: MeshModel | null | undefined, preserveCamera: boolean): void;
    setColor(color: string): void;
    setBackground(background: string | null | undefined): void;
    /** Points the camera at the current model from the default direction. */
    frame(): void;
    dispose(): void;
    private boundingSphere;
    private updateClipping;
    /** Vertex colors are multiplied with the material color, so it must be white for colored models. */
    private applySurfaceColor;
    private removeMesh;
    private readonly resize;
    private readonly requestRender;
}
//# sourceMappingURL=ViewerScene.d.ts.map