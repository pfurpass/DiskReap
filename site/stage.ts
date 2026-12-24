// Gemeinsames Handwerkszeug der drei 3D-Szenen: Kamera, Licht, Texturen.
import {
  CanvasTexture,
  NeutralToneMapping,
  PCFShadowMap,
  PMREMGenerator,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  type Vector3,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
export const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const deg = Math.PI / 180;
export const FOV = 26 * deg;

export type Point = readonly [number, number, number];

export function corners(center: Point, half: Point): Point[] {
  const signs = [-1, 1];
  return signs.flatMap((x) =>
    signs.flatMap((y) =>
      signs.map((z): Point => [center[0] + x * half[0], center[1] + y * half[1], center[2] + z * half[2]]),
    ),
  );
}

export interface Angle {
  azimuth: number;
  elevation: number;
  target: Vector3;
}

/** Freier Bereich für das Objekt in CSS-Pixeln der Zeichenfläche. */
export interface Region {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Fit {
  distance: number;
  x: number;
  y: number;
}

/** Kürzester Abstand und Bildverschiebung, mit denen alle Punkte in den Bereich passen. */
export function fitPoints(
  bounds: Point[],
  angle: Angle,
  region: Region,
  width: number,
  height: number,
  fill = 1,
  fov = FOV,
): Fit {
  const { azimuth, elevation, target } = angle;
  const [sa, ca, se, ce] = [Math.sin(azimuth), Math.cos(azimuth), Math.sin(elevation), Math.cos(elevation)];
  const focal = height / 2 / Math.tan(fov / 2);
  const points = bounds.map(([px, py, pz]) => {
    const x = px - target.x;
    const y = py - target.y;
    const z = pz - target.z;
    return { x: x * ca - z * sa, y: -x * sa * se + y * ce - z * ca * se, near: x * sa * ce + y * se + z * ca * ce };
  });
  const project = (distance: number) => {
    const xs = points.map((p) => (focal * p.x) / (distance - p.near));
    const ys = points.map((p) => (-focal * p.y) / (distance - p.near));
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  };
  const roomX = Math.max(80, region.right - region.left) * fill;
  const roomY = Math.max(80, region.bottom - region.top) * fill;
  let near = Math.max(...points.map((p) => p.near)) + 2;
  let far = 2000;
  for (let i = 0; i < 40; i++) {
    const middle = (near + far) / 2;
    const box = project(middle);
    if (box.right - box.left <= roomX && box.bottom - box.top <= roomY) far = middle;
    else near = middle;
  }
  const box = project(far);
  return {
    distance: far,
    x: (region.left + region.right) / 2 - width / 2 - (box.left + box.right) / 2,
    y: (region.top + region.bottom) / 2 - height / 2 - (box.top + box.bottom) / 2,
  };
}

export function placeCamera(camera: PerspectiveCamera, angle: Angle, fit: Fit, width: number, height: number) {
  const { azimuth, elevation, target } = angle;
  camera.position.set(
    target.x + Math.sin(azimuth) * Math.cos(elevation) * fit.distance,
    target.y + Math.sin(elevation) * fit.distance,
    target.z + Math.cos(azimuth) * Math.cos(elevation) * fit.distance,
  );
  camera.lookAt(target);
  camera.aspect = width / height;
  camera.setViewOffset(width, height, -fit.x, -fit.y, width, height);
}

export function createStage(canvas: HTMLCanvasElement, fov = FOV) {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
    failIfMajorPerformanceCaveat: true,
  });
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.5;
  pmrem.dispose();
  return { renderer, scene, camera: new PerspectiveCamera(fov / deg, 1, 1, 2200) };
}

export function canvasTexture(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (context) draw(context);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
