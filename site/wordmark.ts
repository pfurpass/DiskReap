import { Color, DirectionalLight, InstancedMesh, MeshStandardMaterial, Object3D, Plane, Raycaster, Vector2, Vector3 } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { WORD_DEPTH, partitions, wordCells } from "./layout";
import { type Fit, clamp, corners, createStage, deg, fitPoints, mix, placeCamera, smooth } from "./stage";

const CUBE = 0.9;
/** Lange Brennweite, sonst laufen die hinteren Buchstaben ineinander. */
const LENS = 9 * deg;

export function createWordmark(canvas: HTMLCanvasElement) {
  const { renderer, scene, camera } = createStage(canvas, LENS);
  const key = new DirectionalLight("#ffffff", 2.5);
  key.position.set(-18, 26, 30);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -34, right: 34, top: 22, bottom: -22, far: 110 });
  key.shadow.normalBias = 0.05;
  const rim = new DirectionalLight("#cfd8ff", 1.6);
  rim.position.set(24, 8, -30);
  scene.add(key, rim);

  // Dieselben belegten Gigabyte wie im Einstieg, in derselben Reihenfolge der Partitionen.
  const colors = partitions.flatMap((p) => Array.from({ length: p.used }, () => p.color));
  const count = colors.length;
  const cubes = new InstancedMesh(
    new RoundedBoxGeometry(CUBE, CUBE, CUBE, 2, 0.1),
    new MeshStandardMaterial({ roughness: 0.4, metalness: 0.05 }),
    count,
  );
  cubes.castShadow = true;
  cubes.receiveShadow = true;
  cubes.frustumCulled = false;
  scene.add(cubes);

  const random = (n: number) => {
    const v = Math.sin(n * 91.7 + 3.1) * 43758.5453;
    return v - Math.floor(v);
  };
  const color = new Color();
  const bodies = colors.map((c, i) => {
    color.set(c).multiplyScalar(0.88 + random(i) * 0.2);
    cubes.setColorAt(i, color);
    return {
      a: random(i + 1000),
      b: random(i + 2000),
      c: random(i + 3000),
      offset: new Vector3(),
      speed: new Vector3(),
    };
  });

  let word = wordCells(["DISKREAP_"]);
  let fit: Fit = { distance: 100, x: 0, y: 0 };
  let width = 1;
  let height = 1;
  let shown = 0;
  let turn = 0;
  const pointer = { inside: false, at: new Vector2(), turn: 0 };
  const angle = { azimuth: 0, elevation: 0, target: new Vector3() };
  const rest = { azimuth: -7 * deg, elevation: 10 * deg };
  const ray = new Raycaster();
  const plane = new Plane(new Vector3(0, 0, 1), -WORD_DEPTH / 2);
  const hit = new Vector3();
  const helper = new Object3D();

  /** Trifft der Zeiger die Ebene des Schriftzugs, liegt der Punkt danach in `hit`. */
  function aim(): boolean {
    ray.setFromCamera(pointer.at, camera);
    return ray.ray.intersectPlane(plane, hit) !== null;
  }

  return {
    resize(w: number, h: number, pixelRatio: number) {
      width = w;
      height = h;
      word = wordCells(w < 640 ? ["DISK", "REAP_"] : ["DISKREAP_"]);
      const margin = Math.min(48, w * 0.05);
      const region = { left: margin, right: w - margin, top: h * 0.1, bottom: h * 0.9 };
      const bounds = corners([0, 0, 0], [word.width / 2, word.height / 2, WORD_DEPTH / 2]);
      fit = fitPoints(bounds, { ...angle, ...rest }, region, w, h, 1, LENS);
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(w, h, false);
    },
    /** Zeigerposition in Pixeln der Zeichenfläche, `null` beim Verlassen. */
    point(position: { x: number; y: number } | null) {
      pointer.inside = position !== null;
      if (position) pointer.at.set((position.x / width) * 2 - 1, 1 - (position.y / height) * 2);
      pointer.turn = position ? pointer.at.x * 5 * deg : 0;
    },
    burst() {
      if (!aim()) return;
      bodies.forEach((body, i) => {
        const cell = word.cells[i];
        const dx = cell.x - hit.x;
        const dy = cell.y - hit.y;
        const distance = Math.hypot(dx, dy) + 0.6;
        const force = 70 / (1 + distance * 0.32);
        body.speed.x += (dx / distance) * force + (body.a - 0.5) * 8;
        body.speed.y += (dy / distance) * force + (body.b - 0.5) * 8;
        body.speed.z += force * (0.35 + body.c * 0.7);
      });
    },
    /** `progress`: 0 lose Würfel, 1 fertiger Schriftzug. */
    render(dt: number, progress: number): boolean {
      shown += (progress - shown) * (1 - Math.exp(-dt * 6));
      if (Math.abs(progress - shown) < 0.0005) shown = progress;
      turn += (pointer.turn - turn) * (1 - Math.exp(-dt * 5));
      const t = smooth(clamp(shown));
      angle.azimuth = mix(rest.azimuth - 32 * deg, rest.azimuth, t) + turn;
      angle.elevation = mix(30 * deg, rest.elevation, t);
      placeCamera(camera, angle, fit, width, height);
      camera.updateMatrixWorld();

      const pushing = pointer.inside && shown > 0.6 && aim();
      let energy = 0;
      const step = Math.min(dt, 1 / 30);
      bodies.forEach((body, i) => {
        const cell = word.cells[i];
        const { offset, speed } = body;
        if (pushing) {
          const dx = cell.x + offset.x - hit.x;
          const dy = cell.y + offset.y - hit.y;
          const distance = Math.hypot(dx, dy);
          if (distance < 4) {
            const force = (1 - distance / 4) * 190 * step;
            speed.x += (dx / (distance + 0.3)) * force;
            speed.y += (dy / (distance + 0.3)) * force;
            speed.z += (body.c - 0.25) * force * 1.6;
          }
        }
        // Gedämpfte Feder zurück zum Platz im Schriftzug
        speed.addScaledVector(offset, -46 * step).multiplyScalar(Math.exp(-7 * step));
        offset.addScaledVector(speed, step);
        // Unter ruhendem Zeiger bleiben Würfel verschoben, dann zählt nur ihre Geschwindigkeit.
        energy = Math.max(energy, speed.lengthSq() + (pushing ? 0 : offset.lengthSq()));

        // Von links nach rechts, wie beim Einlesen
        const along = i / count;
        const own = smooth(clamp((shown - along * 0.45 - body.a * 0.15) / 0.4));
        const loose = 1 - own;
        const swirl = Math.sin(own * Math.PI) * 3;
        const spin = loose * (body.b - 0.5) * 7;
        helper.position.set(
          mix((body.a - 0.5) * word.width * 1.25, cell.x, own) + Math.cos(body.c * 6.3) * swirl + offset.x,
          mix((body.b - 0.5) * word.height * 2 - 3, cell.y, own) + Math.sin(body.c * 6.3) * swirl + offset.y,
          mix((body.c - 0.5) * 26, cell.z, own) + offset.z,
        );
        helper.rotation.set(spin + offset.y * 0.35, spin * 0.8 + offset.x * 0.35, spin * 0.6);
        helper.updateMatrix();
        cubes.setMatrixAt(i, helper.matrix);
      });
      cubes.instanceMatrix.needsUpdate = true;
      renderer.render(scene, camera);
      return shown !== progress || energy > 0.0004 || Math.abs(pointer.turn - turn) > 0.0005;
    },
    dispose: () => renderer.dispose(),
  };
}
