import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { ViewerScene } from "./ViewerScene.js";
const containerStyle = { position: "relative", width: "100%", height: "100%", overflow: "hidden" };
const canvasHostStyle = { position: "absolute", inset: 0 };
export const ModelViewer = forwardRef(function ModelViewer({ model, color = "#f9d72c", background, preserveCamera = true, className, style, children }, ref) {
    const hostRef = useRef(null);
    const sceneRef = useRef(null);
    const preserveCameraRef = useRef(preserveCamera);
    preserveCameraRef.current = preserveCamera;
    const modelRef = useRef(null);
    // Declared first so the scene exists when the effects below run on mount.
    useEffect(() => {
        const scene = new ViewerScene(hostRef.current);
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
    useImperativeHandle(ref, () => ({ resetCamera: () => sceneRef.current?.frame(), getModel: () => modelRef.current }), []);
    return (_jsxs("div", { className: className, style: { ...containerStyle, ...style }, children: [_jsx("div", { ref: hostRef, style: canvasHostStyle }), children] }));
});
//# sourceMappingURL=ModelViewer.js.map