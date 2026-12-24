import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Path,
  PlaneGeometry,
  Shape,
  type Texture,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { COLUMNS, IMAGE, ROWS, buildCells, imageSlot, partitions } from "./layout";
import {
  type Angle,
  type Fit,
  type Point,
  type Region,
  canvasTexture,
  clamp,
  corners,
  createStage,
  deg,
  fitPoints,
  mix,
  placeCamera,
  smooth,
} from "./stage";

/** Stationen: 0 Laufwerk, 1 gelesen, 2 Image, 3 zurückgeschrieben. */
export const LAST_STATION = 3;

const CUBE = 0.86;
const BRICK_PITCH = 0.9;
const BRICK_Y = 7;
/** Mitte der Platine; das Zellenraster ist zum Anschluss hin versetzt. */
const BOARD_CENTER = 5.5;
const BOARD_HALF = { x: 34, z: 11.4 };

interface View extends Angle {
  /** Punkte, die vollständig im freien Bereich liegen müssen. */
  bounds: Point[];
  /** Anteil des freien Bereichs, der genutzt wird. */
  fill: number;
}

const boardBounds = corners([BOARD_CENTER, 0, 0], [BOARD_HALF.x + 0.2, 0.95, BOARD_HALF.z + 0.2]);
const views: View[] = [
  { azimuth: 36 * deg, elevation: 42 * deg, target: new Vector3(BOARD_CENTER, 0, 0), bounds: boardBounds, fill: 1 },
  {
    azimuth: 18 * deg,
    elevation: 25 * deg,
    target: new Vector3(BOARD_CENTER, 5, 0),
    bounds: [...boardBounds, ...corners([0, 11, 0], [COLUMNS / 2, 1, ROWS / 2])],
    fill: 1,
  },
  {
    azimuth: 40 * deg,
    elevation: 28 * deg,
    target: new Vector3(0, BRICK_Y, 0),
    bounds: corners([0, BRICK_Y, 0], [(IMAGE.x * BRICK_PITCH + 1) / 2, (IMAGE.y * BRICK_PITCH + 1) / 2, (IMAGE.z * BRICK_PITCH + 1) / 2]),
    fill: 0.78,
  },
  { azimuth: -28 * deg, elevation: 42 * deg, target: new Vector3(BOARD_CENTER, 0, 0), bounds: boardBounds, fill: 1 },
];

export function fitView(station: number, region: Region, width: number, height: number): Fit {
  const view = views[station];
  return fitPoints(view.bounds, view, region, width, height, view.fill);
}

/** M.2-Platine mit Kontakten, Controller und Beschriftung. Oberkante liegt bei y = 0. */
export function createBoard(tint: string, label: string) {
  const board = new Group();
  const { x: hx, z: hz } = BOARD_HALF;

  const outline = new Shape();
  outline.moveTo(-hx, -hz);
  outline.lineTo(hx, -hz);
  // Kodierkerbe zwischen den Kontakten
  outline.lineTo(hx, 4.2);
  outline.lineTo(hx - 3.4, 4.2);
  outline.lineTo(hx - 3.4, 5.6);
  outline.lineTo(hx, 5.6);
  outline.lineTo(hx, hz);
  outline.lineTo(-hx, hz);
  // Halbrunde Aussparung für die Schraube
  outline.lineTo(-hx, 2.2);
  outline.absarc(-hx, 0, 2.2, Math.PI / 2, -Math.PI / 2, true);
  outline.lineTo(-hx, -hz);
  const hole = new Path();
  hole.absarc(hx - 5.6, -hz + 1.6, 0.45, 0, Math.PI * 2);
  outline.holes.push(hole);

  const body = new Mesh(
    new ExtrudeGeometry(outline, { depth: 0.8, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 2, curveSegments: 20 }),
    new MeshStandardMaterial({ color: tint, roughness: 0.42, metalness: 0.35 }),
  );
  body.rotation.x = -Math.PI / 2;
  body.position.set(BOARD_CENTER, -0.92, 0);
  body.receiveShadow = true;
  board.add(body);

  const decal = (texture: Texture, w: number, d: number, x: number, y: number, opacity = 1) => {
    const mesh = new Mesh(
      new PlaneGeometry(w, d),
      new MeshStandardMaterial({ map: texture, transparent: true, opacity, roughness: 0.6, depthWrite: false }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, 0);
    mesh.receiveShadow = true;
    board.add(mesh);
  };
  // Raster der Speicherzellen
  decal(
    canvasTexture(1000, 400, (c) => {
      c.strokeStyle = "#ffffff";
      c.lineWidth = 1;
      for (let i = 0; i <= COLUMNS; i++) c.strokeRect(i * 20, 0, 0, 400);
      for (let i = 0; i <= ROWS; i++) c.strokeRect(0, i * 20, 1000, 0);
    }),
    COLUMNS,
    ROWS,
    0,
    0.03,
    0.14,
  );

  const chip = new Mesh(
    new RoundedBoxGeometry(6.6, 0.9, 12, 2, 0.14),
    new MeshStandardMaterial({ color: "#08080a", roughness: 0.55, metalness: 0.1 }),
  );
  chip.position.set(30.2, 0.45, -1.2);
  chip.castShadow = true;
  chip.receiveShadow = true;
  board.add(chip);
  const print = new Mesh(
    new PlaneGeometry(6, 11.4),
    new MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      map: canvasTexture(480, 912, (c) => {
        c.translate(240, 456);
        c.rotate(-Math.PI / 2);
        c.textAlign = "center";
        c.fillStyle = "#c9c9d1";
        c.font = '600 112px "IBM Plex Sans Variable", sans-serif';
        c.fillText("DiskReap", 0, 0);
        c.fillStyle = "#85858f";
        c.font = '500 62px "JetBrains Mono Variable", monospace';
        c.fillText(label, 0, 104);
      }),
    }),
  );
  print.rotation.x = -Math.PI / 2;
  print.position.set(30.2, 0.92, -1.2);
  board.add(print);

  const helper = new Object3D();
  const gold = new MeshStandardMaterial({ color: "#e0b04a", roughness: 0.28, metalness: 1 });
  const pads: number[] = [];
  for (let z = -hz + 1; z < hz - 0.6; z += 0.62) if (z < 3.8 || z > 6) pads.push(z);
  const contacts = new InstancedMesh(new BoxGeometry(2.4, 0.06, 0.38), gold, pads.length);
  pads.forEach((z, i) => {
    // Die Form liegt gespiegelt in der Ebene, deshalb das negative z.
    helper.position.set(BOARD_CENTER + hx - 1.3, 0.05, -z);
    helper.updateMatrix();
    contacts.setMatrixAt(i, helper.matrix);
  });
  board.add(contacts);

  const parts: [number, number][] = [
    [28, 7], [29.5, 7], [31, 7], [32.5, 7], [28, 9], [29.5, 9], [31, 9], [28, -9.5], [29.5, -9.5], [31, -9.5], [32.5, -9.5],
  ];
  const small = new InstancedMesh(
    new BoxGeometry(0.9, 0.42, 1.25),
    new MeshStandardMaterial({ color: "#8d7f6d", roughness: 0.5, metalness: 0.4 }),
    parts.length,
  );
  parts.forEach(([x, z], i) => {
    helper.position.set(x, 0.21, z);
    helper.updateMatrix();
    small.setMatrixAt(i, helper.matrix);
  });
  small.castShadow = true;
  board.add(small);
  return board;
}

export interface Placement {
  width: number;
  height: number;
  /** Je Station der Bereich neben oder unter dem Text. */
  regions: Region[];
  pixelRatio: number;
}

export function createScene(canvas: HTMLCanvasElement) {
  const { renderer, scene, camera } = createStage(canvas);

  const key = new DirectionalLight("#ffffff", 2.3);
  key.position.set(-26, 46, 22);
  key.target.position.set(BOARD_CENTER, 0, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -42;
  key.shadow.camera.right = 42;
  key.shadow.camera.top = 30;
  key.shadow.camera.bottom = -30;
  key.shadow.camera.far = 130;
  key.shadow.normalBias = 0.05;
  key.shadow.radius = 3;
  const rim = new DirectionalLight("#cfd8ff", 1.5);
  rim.position.set(30, 12, -40);
  scene.add(key, key.target, rim);

  const oldBoard = createBoard("#25272f", "1 TB");
  const newBoard = createBoard("#16294a", "1 TB");
  scene.add(oldBoard, newBoard);

  const cells = buildCells();
  const used = cells.filter((c) => c.used);
  const empty = cells.filter((c) => !c.used);
  const helper = new Object3D();
  const color = new Color();

  const cubes = new InstancedMesh(
    new RoundedBoxGeometry(CUBE, CUBE, CUBE, 2, 0.1),
    new MeshStandardMaterial({ roughness: 0.4, metalness: 0.05 }),
    used.length,
  );
  cubes.castShadow = true;
  cubes.receiveShadow = true;
  cubes.frustumCulled = false;
  used.forEach((c, i) => {
    color.set(partitions[c.partition].color).multiplyScalar(0.86 + c.random * 0.22);
    cubes.setColorAt(i, color);
  });

  const tiles = new InstancedMesh(
    new BoxGeometry(CUBE, 0.12, CUBE),
    new MeshStandardMaterial({ roughness: 0.7, metalness: 0.1 }),
    empty.length,
  );
  tiles.receiveShadow = true;
  tiles.frustumCulled = false;
  const dark = new Color("#15161a");
  empty.forEach((c, i) => {
    const p = partitions[c.partition];
    color.set(p.color).lerp(dark, p.name ? 0.8 : 0.88);
    tiles.setColorAt(i, color);
  });
  scene.add(cubes, tiles);

  // Rahmen um das Image: aus vielen Würfeln ist eine Datei geworden.
  const frameMaterial = new LineBasicMaterial({ color: "#f5f5f6", transparent: true });
  const frame = new LineSegments(
    new EdgesGeometry(
      new BoxGeometry(IMAGE.x * BRICK_PITCH + 0.9, IMAGE.y * BRICK_PITCH + 0.9, IMAGE.z * BRICK_PITCH + 0.9),
    ),
    frameMaterial,
  );
  frame.position.y = BRICK_Y;
  scene.add(frame);

  // Lichtvorhang, der beim Lesen über das Laufwerk fährt.
  const scanMaterial = new MeshBasicMaterial({
    transparent: true,
    side: DoubleSide,
    depthWrite: false,
    blending: AdditiveBlending,
    map: canvasTexture(8, 256, (c) => {
      const gradient = c.createLinearGradient(0, 0, 0, 256);
      gradient.addColorStop(0, "rgba(255,255,255,0)");
      gradient.addColorStop(1, "rgba(255,255,255,.5)");
      c.fillStyle = gradient;
      c.fillRect(0, 0, 8, 256);
    }),
  });
  const scan = new Mesh(new PlaneGeometry(ROWS + 1.5, 9), scanMaterial);
  scan.rotation.y = Math.PI / 2;
  scan.position.y = 4.5;
  scene.add(scan);

  const home = (c: { x: number; z: number }) => ({ x: c.x - COLUMNS / 2 + 0.5, z: c.z - ROWS / 2 + 0.5 });
  const paths = used.map((c, n) => {
    const slot = imageSlot(n, used.length);
    const previous = n > 0 ? imageSlot(n - 1, used.length).slot : -1;
    const { x, z } = home(c);
    return {
      x,
      z,
      random: c.random,
      order: n / used.length,
      liftY: 7 + c.random * 4,
      brickX: (slot.x - (IMAGE.x - 1) / 2) * BRICK_PITCH,
      brickY: BRICK_Y + (slot.y - (IMAGE.y - 1) / 2) * BRICK_PITCH,
      brickZ: (slot.z - (IMAGE.z - 1) / 2) * BRICK_PITCH,
      // Teilt sich den Platz mit dem Vorgänger und geht in ihm auf.
      merged: slot.slot === previous,
    };
  });

  let placement: Placement = { width: 1, height: 1, regions: [], pixelRatio: 1 };
  let fits: Fit[] = [];
  let station = 0;
  let intro = 1;
  const turn = { x: 0, y: 0 };

  function placeCubes() {
    const read = clamp(station);
    const pack = clamp(station - 1);
    const write = clamp(station - 2);
    paths.forEach((p, i) => {
      const along = (p.x + COLUMNS / 2) / COLUMNS;
      const appear = smooth(clamp(intro * 1.7 - along * 0.55 - p.random * 0.15));
      let x = p.x;
      let y = CUBE / 2 + 0.03;
      let z = p.z;
      let scale = appear;
      let spin = 0;

      if (write > 0) {
        const t = smooth(clamp((write - 0.18 - p.order * 0.4) / 0.42));
        x = mix(p.brickX, p.x, t);
        z = mix(p.brickZ, p.z, t);
        y = mix(p.brickY, CUBE / 2 + 0.03, t) + Math.sin(t * Math.PI) * (4 + p.random * 5);
        spin = Math.sin(t * Math.PI) * (p.random - 0.5) * 5;
        scale = p.merged ? clamp(t * 8) : 1;
      } else {
        const lift = smooth(clamp((read - along * 0.62) / 0.38));
        y += lift * p.liftY;
        spin = lift * (p.random - 0.5) * 0.9;
        if (pack > 0) {
          const t = smooth(clamp((pack - ((p.order * 7919) % 1) * 0.4) / 0.6));
          const swirl = Math.sin(t * Math.PI);
          const angle = p.random * Math.PI * 2;
          x = mix(p.x, p.brickX, t) + Math.cos(angle) * swirl * 5;
          z = mix(p.z, p.brickZ, t) + Math.sin(angle) * swirl * 5;
          y = mix(y, p.brickY, t) + swirl * (p.random - 0.3) * 5;
          spin = mix(spin, 0, t) + swirl * (p.random - 0.5) * 6;
          if (p.merged) scale = 1 - clamp((t - 0.9) / 0.1);
        }
      }
      helper.position.set(x, y, z);
      helper.rotation.set(spin * 0.7, spin, spin * 0.4);
      helper.scale.setScalar(Math.max(scale, 0.0001));
      helper.updateMatrix();
      cubes.setMatrixAt(i, helper.matrix);
    });
    cubes.instanceMatrix.needsUpdate = true;

    helper.rotation.set(0, 0, 0);
    empty.forEach((c, i) => {
      const { x, z } = home(c);
      const along = (x + COLUMNS / 2) / COLUMNS;
      const scale =
        station > 2
          ? smooth(clamp((write - 0.62 - along * 0.2) / 0.18))
          : smooth(clamp(intro * 1.7 - along * 0.55)) * (1 - smooth(clamp((read - along * 0.62) / 0.2)));
      helper.position.set(x, 0.09, z);
      helper.scale.setScalar(Math.max(scale, 0.0001));
      helper.updateMatrix();
      tiles.setMatrixAt(i, helper.matrix);
    });
    tiles.instanceMatrix.needsUpdate = true;

    oldBoard.position.y = -smooth(clamp(pack * 1.3)) * 70;
    oldBoard.visible = pack < 0.8;
    newBoard.position.y = -(1 - smooth(clamp(write * 1.8))) * 70;
    newBoard.visible = write > 0;

    scan.position.x = mix(-COLUMNS / 2 - 1, COLUMNS / 2 + 1, clamp(read / 0.72));
    scanMaterial.opacity = Math.sin(clamp(read / 0.72) * Math.PI) ** 0.5;
    scan.visible = read > 0 && read < 0.72;

    const framed = station <= 2 ? clamp((pack - 0.86) / 0.14) : 1 - clamp(write / 0.12);
    frameMaterial.opacity = framed * 0.55;
    frame.visible = framed > 0;
    frame.scale.setScalar(1 + (1 - framed) * 0.25);
  }

  function moveCamera() {
    const { width, height } = placement;
    const from = Math.min(LAST_STATION - 1, Math.floor(station));
    const along = clamp(station - from);
    const t = smooth(along);
    // Erst sammeln, dann heranfahren. Beim Restore umgekehrt: erst Abstand, dann verteilen.
    const zoom = from === 1 ? smooth(clamp((along - 0.4) / 0.6)) : from === 2 ? smooth(clamp(along / 0.5)) : t;
    const a = views[from];
    const b = views[from + 1];
    const azimuth = mix(a.azimuth, b.azimuth, t) + turn.x;
    const elevation = clamp(mix(a.elevation, b.elevation, t) + turn.y, 8 * deg, 80 * deg);
    // Logarithmisch mischen, sonst springt der Zoom.
    const distance = Math.exp(mix(Math.log(fits[from].distance), Math.log(fits[from + 1].distance), zoom));
    const target = helper.position.lerpVectors(a.target, b.target, zoom);
    placeCamera(
      camera,
      { azimuth, elevation, target },
      { distance, x: mix(fits[from].x, fits[from + 1].x, zoom), y: mix(fits[from].y, fits[from + 1].y, zoom) },
      width,
      height,
    );
  }

  return {
    resize(next: Placement) {
      placement = next;
      fits = next.regions.map((region, i) => fitView(i, region, next.width, next.height));
      renderer.setPixelRatio(next.pixelRatio);
      renderer.setSize(next.width, next.height, false);
    },
    render(state: { station: number; intro: number; turnX: number; turnY: number }) {
      station = clamp(state.station, 0, LAST_STATION);
      intro = state.intro;
      turn.x = state.turnX;
      turn.y = state.turnY;
      placeCubes();
      moveCamera();
      renderer.render(scene, camera);
    },
    dispose: () => renderer.dispose(),
  };
}

export type DriveScene = ReturnType<typeof createScene>;
