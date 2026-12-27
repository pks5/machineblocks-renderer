import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  type Sphere,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { MeshModel } from "../mesh/model.js";

const VIEW_DIRECTION = new Vector3(1, -1.4, 1).normalize();
const FIELD_OF_VIEW = 40;

/** Imperative three.js scene behind `ModelViewer`. One instance owns one WebGL context. */
export class ViewerScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 1000);
  private readonly controls: OrbitControls;
  private readonly material = new MeshStandardMaterial({ roughness: 0.65, metalness: 0.05, side: DoubleSide });
  private readonly resizeObserver: ResizeObserver;
  private mesh: Mesh | null = null;
  private surfaceColor = new Color();
  private framed = false;
  private frameRequest = 0;

  constructor(private readonly container: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const canvas = this.renderer.domElement;
    canvas.style.display = "block";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.touchAction = "none";
    container.appendChild(canvas);

    this.camera.up.set(0, 0, 1);
    this.camera.position.copy(VIEW_DIRECTION).multiplyScalar(100);
    const hemisphere = new HemisphereLight(0xffffff, 0x666677, 1.6);
    hemisphere.position.set(0, 0, 1);
    const key = new DirectionalLight(0xffffff, 1.8);
    key.position.set(-1, 1.5, 2);
    this.camera.add(key);
    this.scene.add(hemisphere, this.camera);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.screenSpacePanning = true;
    this.controls.zoomToCursor = true;
    this.controls.addEventListener("change", this.requestRender);

    this.resizeObserver = new ResizeObserver(this.resize);
    this.resizeObserver.observe(container);
    this.resize();
  }

  setModel(model: MeshModel | null | undefined, preserveCamera: boolean): void {
    this.removeMesh();
    if (model && model.positions.length > 0) {
      const geometry = createGeometry(model);
      this.material.vertexColors = Boolean(model.colors);
      this.material.transparent = hasTranslucency(model.colors);
      this.material.needsUpdate = true;
      this.applySurfaceColor();
      this.mesh = new Mesh(geometry, this.material);
      this.scene.add(this.mesh);
      if (!this.framed || !preserveCamera) this.frame();
      else this.updateClipping();
    }
    this.requestRender();
  }

  setColor(color: string): void {
    this.surfaceColor.set(color);
    this.applySurfaceColor();
    this.requestRender();
  }

  setBackground(background: string | null | undefined): void {
    this.scene.background = background ? new Color(background) : null;
    this.requestRender();
  }

  /** Points the camera at the current model from the default direction. */
  frame(): void {
    const sphere = this.boundingSphere();
    if (!sphere) return;
    const radius = Math.max(sphere.radius, 1e-3);
    const distance = (radius / Math.sin((FIELD_OF_VIEW * Math.PI) / 360)) * 1.15;
    this.camera.position.copy(VIEW_DIRECTION).multiplyScalar(distance).add(sphere.center);
    this.controls.target.copy(sphere.center);
    this.framed = true;
    this.updateClipping();
    this.controls.update();
    this.requestRender();
  }

  dispose(): void {
    cancelAnimationFrame(this.frameRequest);
    this.resizeObserver.disconnect();
    this.controls.removeEventListener("change", this.requestRender);
    this.controls.dispose();
    this.removeMesh();
    this.material.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  private boundingSphere(): Sphere | null {
    const geometry = this.mesh?.geometry;
    if (!geometry) return null;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    return geometry.boundingSphere;
  }

  private updateClipping(): void {
    const sphere = this.boundingSphere();
    if (!sphere) return;
    const distance = this.camera.position.distanceTo(sphere.center);
    const radius = Math.max(sphere.radius, 1e-3);
    this.camera.near = Math.max(distance - radius * 4, radius / 1000);
    this.camera.far = distance + radius * 4;
    this.camera.updateProjectionMatrix();
    this.controls.maxDistance = radius * 50;
  }

  /** Vertex colors are multiplied with the material color, so it must be white for colored models. */
  private applySurfaceColor(): void {
    if (this.material.vertexColors) this.material.color.set(0xffffff);
    else this.material.color.copy(this.surfaceColor);
  }

  private removeMesh(): void {
    if (!this.mesh) return;
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh = null;
  }

  private readonly resize = (): void => {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width === 0 || height === 0) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.requestRender();
  };

  private readonly requestRender = (): void => {
    if (this.frameRequest) return;
    this.frameRequest = requestAnimationFrame(() => {
      this.frameRequest = 0;
      this.updateClipping();
      this.renderer.render(this.scene, this.camera);
    });
  };
}

function createGeometry(model: MeshModel): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(model.positions, 3));
  if (model.indices) geometry.setIndex(new BufferAttribute(model.indices, 1));
  if (model.colors) geometry.setAttribute("color", new BufferAttribute(srgbToLinear(model.colors), 4));
  if (model.normals) geometry.setAttribute("normal", new BufferAttribute(model.normals, 3));
  else geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** three.js expects vertex colors in linear space; model colors are sRGB. */
function srgbToLinear(colors: Float32Array): Float32Array {
  const linear = new Float32Array(colors.length);
  for (let i = 0; i < colors.length; i++) {
    const c = colors[i]!;
    linear[i] = i % 4 === 3 ? c : c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }
  return linear;
}

function hasTranslucency(colors: Float32Array | undefined): boolean {
  if (!colors) return false;
  for (let i = 3; i < colors.length; i += 4) if (colors[i]! < 1) return true;
  return false;
}
