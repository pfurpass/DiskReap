import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  TorusGeometry,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { partitions } from "./layout";
import { createBoard } from "./scene";
import { canvasTexture, clamp, createStage, deg, mix, placeCamera, smooth } from "./stage";

/** Abstand der Laufwerke. Jedes steht mittig über seiner Spalte im HTML. */
const SPACING = 15;
/** Lange Brennweite, damit auch die äußeren Laufwerke gerade über ihrer Spalte stehen. */
const LENS = 8 * deg;
const PLATE = { x: 11.4, y: 0.5, z: 11.4 };
const CAGE = { x: 10.6, y: 5.6, z: 10.6 };
const CAGE_TOP = PLATE.y + CAGE.y;
const CUBE = 0.58;
const PITCH = 0.62;
/** Kleines Image, aus dem testweise geschrieben wird. */
const BRICK = { x: 6, y: 2, z: 3 };
const COUNT = BRICK.x * BRICK.y * BRICK.z;
const SOURCE = new Vector3(0, 8.7, -3);
const GOOD = new Color("#3dd68c");
const WARN = new Color("#ff9f43");

const DELAY = 0.024;
const TRAVEL = 0.55;
const AFTER = 0.95;
const REFILL = 0.4;
const WRITE_TIME = COUNT * DELAY + TRAVEL + AFTER + REFILL;

const metal = (color: string, roughness = 0.35) => new MeshStandardMaterial({ color, roughness, metalness: 0.85 });
const plastic = (color: string, roughness = 0.5) => new MeshStandardMaterial({ color, roughness, metalness: 0.1 });

function box(w: number, h: number, d: number, material: MeshStandardMaterial, x = 0, y = 0, z = 0, radius = 0.15) {
  const mesh = new Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(radius, h / 2.01)), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function print(w: number, d: number, lines: string[], size = 104) {
  const mesh = new Mesh(
    new PlaneGeometry(w, d),
    new MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      map: canvasTexture(512, Math.round((512 * d) / w), (c) => {
        c.textAlign = "center";
        c.translate(256, (256 * d) / w);
        c.fillStyle = "#1b1b1e";
        lines.forEach((line, i) => {
          c.font = `600 ${size}px "IBM Plex Sans Variable", sans-serif`;
          c.fillText(line, 0, (i + 0.85 - lines.length / 2) * size);
        });
      }),
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

function nvme() {
  const group = new Group();
  const board = createBoard("#25272f", "1 TB");
  let x = -25;
  for (const p of partitions) {
    if (p.name) {
      const width = p.cells / 20;
      board.add(box(Math.max(0.6, width - 0.7), 2.4, 18.6, plastic(p.color, 0.4), x + width / 2, 1.25, 0, 0.3));
    }
    x += p.cells / 20;
  }
  board.position.x = -5.5;
  const scaled = new Group();
  scaled.add(board);
  scaled.scale.setScalar(0.165);
  scaled.rotation.y = 48 * deg;
  scaled.position.y = 0.2;
  group.add(scaled);
  return group;
}

function hardDisk() {
  const group = new Group();
  group.add(box(6.8, 1.7, 9.4, metal("#4a4e58", 0.5), 0, 0.85, 0, 0.25));
  group.add(box(6.4, 0.14, 9, metal("#c3c7d0", 0.3), 0, 1.76, 0, 0.06));
  const platter = new Mesh(new CylinderGeometry(2.8, 2.8, 0.08, 64), metal("#9da2ad", 0.22));
  platter.position.set(0, 1.86, -1.3);
  platter.receiveShadow = true;
  group.add(platter);
  // 3,2 von 4 TB sind Partition, der Rest ist frei.
  group.add(box(4.5, 0.12, 0.8, plastic(partitions[1].color, 0.4), -0.6, 1.88, 3.7, 0.05));
  group.add(box(1.1, 0.12, 0.8, plastic("#5a5a63"), 2.28, 1.88, 3.7, 0.05));
  const label = print(4.4, 1.9, ["4 TB"], 130);
  label.position.set(0, 1.92, -1.3);
  group.add(label);
  const screws = new InstancedMesh(new CylinderGeometry(0.2, 0.2, 0.1, 16), metal("#6c717d", 0.3), 4);
  const helper = new Object3D();
  [-1, 1].forEach((sx, i) =>
    [-1, 1].forEach((sz, j) => {
      helper.position.set(sx * 2.85, 1.87, sz * 4.15);
      helper.updateMatrix();
      screws.setMatrixAt(i * 2 + j, helper.matrix);
    }),
  );
  group.add(screws);
  group.rotation.y = -16 * deg;
  return group;
}

function stick() {
  const group = new Group();
  group.add(box(3.4, 1.3, 5.6, plastic("#1c1d22", 0.35), 0, 0.85, -1.3, 0.45));
  group.add(box(2.5, 0.8, 2.9, metal("#c3c7d0", 0.28), 0, 0.85, 2.8, 0.06));
  for (const x of [-0.6, 0.6]) group.add(box(0.5, 0.05, 0.5, plastic("#1c1d22"), x, 1.25, 3, 0.02));
  group.add(box(2.1, 0.1, 3, plastic("#e878a8", 0.4), 0, 1.53, -1.5, 0.05));
  const label = print(2, 2.6, ["32", "GB"], 230);
  label.position.set(0, 1.6, -1.6);
  group.add(label);
  group.rotation.y = 24 * deg;
  return group;
}

function padlock() {
  const group = new Group();
  const material = new MeshStandardMaterial({ color: WARN, roughness: 0.3, metalness: 0.35 });
  group.add(box(2.3, 1.8, 0.8, material, 0, 0.9, 0, 0.25));
  const shackle = new Group();
  const arc = new Mesh(new TorusGeometry(0.68, 0.17, 12, 32, Math.PI), metal("#d5d8de", 0.25));
  arc.position.y = 0.65;
  shackle.add(arc);
  for (const x of [-0.68, 0.68]) {
    const leg = new Mesh(new CylinderGeometry(0.17, 0.17, 0.9, 12), arc.material);
    leg.position.set(x, 0.25, 0);
    shackle.add(leg);
  }
  shackle.position.y = 1.75;
  group.add(shackle);
  const hole = new Mesh(new CylinderGeometry(0.24, 0.24, 0.1, 20), plastic("#2a1a0a"));
  hole.rotation.x = Math.PI / 2;
  hole.position.set(0, 0.9, 0.4);
  group.add(hole);
  return { group, shackle };
}

interface Write {
  drive: number;
  blocked: boolean;
  time: number;
}

export function createDrives(canvas: HTMLCanvasElement) {
  const { renderer, scene, camera } = createStage(canvas, LENS);
  const key = new DirectionalLight("#ffffff", 2.4);
  key.position.set(-14, 34, 18);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -26, right: 26, top: 18, bottom: -18, far: 80 });
  key.shadow.normalBias = 0.04;
  key.shadow.radius = 3;
  const rim = new DirectionalLight("#cfd8ff", 1.4);
  rim.position.set(18, 10, -30);
  scene.add(key, rim);

  const slots = [nvme(), hardDisk(), stick()].map((model, i) => {
    const slot = new Group();
    slot.position.x = (i - 1) * SPACING;
    slot.add(box(PLATE.x, PLATE.y, PLATE.z, plastic("#1a1b20", 0.6), 0, PLATE.y / 2, 0, 0.2));
    model.position.y = PLATE.y;
    slot.add(model);

    const edge = new LineBasicMaterial({ color: GOOD });
    const outline = new LineSegments(new EdgesGeometry(new BoxGeometry(PLATE.x + 0.1, 0.02, PLATE.z + 0.1)), edge);
    outline.position.y = PLATE.y;
    slot.add(outline);

    const cage = new Group();
    const shell = new BoxGeometry(CAGE.x, CAGE.y, CAGE.z).translate(0, CAGE.y / 2, 0);
    const bars = new LineBasicMaterial({ color: WARN, transparent: true });
    const glass = new MeshBasicMaterial({ color: WARN, transparent: true, side: DoubleSide, depthWrite: false });
    cage.add(new Mesh(shell, glass), new LineSegments(new EdgesGeometry(shell), bars));
    cage.position.y = PLATE.y;
    slot.add(cage);

    const lock = padlock();
    lock.group.position.set(0, PLATE.y, CAGE.z / 2 + 0.55);
    slot.add(lock.group);
    scene.add(slot);
    return { slot, model, edge, cage, bars, glass, lock, closed: 0, wanted: 0, flash: 0 };
  });

  const cubes = new InstancedMesh(
    new RoundedBoxGeometry(CUBE, CUBE, CUBE, 2, 0.07),
    new MeshStandardMaterial({ roughness: 0.4, metalness: 0.05 }),
    COUNT,
  );
  cubes.castShadow = true;
  cubes.frustumCulled = false;
  scene.add(cubes);
  const random = (n: number) => {
    const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const color = new Color();
  const parts = Array.from({ length: COUNT }, (_, i) => {
    const column = Math.floor(i / (BRICK.y * BRICK.z));
    // Farbverteilung wie beim Image oben.
    color.set(partitions[column < 1 ? 1 : column < 4 ? 2 : 3].color);
    cubes.setColorAt(i, color);
    return {
      home: new Vector3(
        SOURCE.x + (column - (BRICK.x - 1) / 2) * PITCH,
        SOURCE.y + ((i % BRICK.y) - (BRICK.y - 1) / 2) * PITCH,
        SOURCE.z + ((Math.floor(i / BRICK.y) % BRICK.z) - (BRICK.z - 1) / 2) * PITCH,
      ),
      // Landeplatz auf dem Laufwerk als Raster von 6 × 6
      gridX: ((i % 6) - 2.5) * PITCH,
      gridZ: (Math.floor(i / 6) - 2.5) * PITCH,
      a: random(i),
      b: random(i + 100),
      c: random(i + 200),
    };
  });

  let writing: Write | null = null;
  let next: Omit<Write, "time"> | null = null;
  let width = 1;
  let height = 1;
  const helper = new Object3D();

  function placeCubes() {
    for (const s of slots) s.flash = 0;
    parts.forEach((p, i) => {
      let { x, y, z } = p.home;
      let scale = 1;
      let spin = 0;
      if (writing) {
        const slot = slots[writing.drive];
        const t = writing.time - i * DELAY;
        const top = writing.blocked ? CAGE_TOP + CUBE / 2 : PLATE.y + 1.95 + CUBE / 2;
        const goalX = slot.slot.position.x + (writing.blocked ? (p.a - 0.5) * 6.5 : p.gridX);
        const goalZ = writing.blocked ? (p.b - 0.5) * 6 : p.gridZ;
        if (t > 0 && t <= TRAVEL) {
          const u = t / TRAVEL;
          const fall = u * u;
          x = mix(x, goalX, smooth(u));
          z = mix(z, goalZ, smooth(u));
          y = mix(y, top, fall) + Math.sin(u * Math.PI) * 1.6;
          spin = writing.blocked ? u * (p.c - 0.5) * 5 : Math.sin(u * Math.PI) * (p.c - 0.5) * 4;
        } else if (t > TRAVEL) {
          const after = t - TRAVEL;
          x = goalX;
          y = top;
          z = goalZ;
          if (writing.blocked) {
            // Prallt am Käfig ab und fliegt nach außen weg.
            x += (p.a - 0.5) * 13 * after;
            z += (2 + p.b * 6) * after;
            y += (5 + p.c * 6) * after - 15 * after * after;
            spin = (p.c - 0.5) * (5 + after * 14);
            scale = 1 - smooth(clamp((after - 0.35) / 0.5));
            slot.flash = Math.max(slot.flash, 1 - after / 0.3);
          } else {
            const sink = smooth(clamp((after - 0.3) / 0.45));
            y -= sink * 1.2;
            scale = 1 - sink;
            slot.flash = Math.max(slot.flash, Math.sin(clamp(after / 0.8) * Math.PI));
          }
        }
        const refill = writing.time - (WRITE_TIME - REFILL);
        if (refill > 0) {
          ({ x, y, z } = p.home);
          spin = 0;
          scale = smooth(clamp((refill / REFILL) * 1.5 - (i / COUNT) * 0.5));
        }
      }
      helper.position.set(x, y, z);
      helper.rotation.set(spin * 0.8, spin, spin * 0.5);
      helper.scale.setScalar(Math.max(scale, 0.0001));
      helper.updateMatrix();
      cubes.setMatrixAt(i, helper.matrix);
    });
    cubes.instanceMatrix.needsUpdate = true;
  }

  function placeSlots() {
    slots.forEach((s, i) => {
      const rise = smooth(s.closed);
      const blockedHit = writing?.blocked && writing.drive === i ? s.flash : 0;
      s.cage.visible = s.closed > 0.01;
      s.cage.scale.y = Math.max(0.001, rise);
      s.bars.opacity = 0.55 * rise + 0.45 * blockedHit;
      s.glass.opacity = 0.035 * rise + 0.2 * blockedHit;
      const shake = blockedHit * Math.sin((writing?.time ?? 0) * 70) * 0.09;
      s.cage.position.x = shake;
      const pop = smooth(clamp(s.closed * 1.6 - 0.6));
      s.lock.group.visible = pop > 0.01;
      s.lock.group.scale.setScalar(Math.max(0.001, pop) * (1 + blockedHit * 0.16));
      s.lock.group.position.x = shake * 2;
      // Der Bügel rastet als Letztes ein.
      s.lock.shackle.position.y = 1.75 + (1 - smooth(clamp((s.closed - 0.75) / 0.25))) * 0.6;
      const accepted = writing && !writing.blocked && writing.drive === i ? s.flash : 0;
      s.edge.color.lerpColors(GOOD, WARN, rise).multiplyScalar(0.75 + accepted * 1.2);
      s.model.position.y = PLATE.y - accepted * 0.12;
    });
  }

  return {
    /** Welche Laufwerke gesperrt sind. Der Käfig fährt dann hoch oder herunter. */
    setLocks(locks: boolean[], instant = false) {
      slots.forEach((s, i) => {
        s.wanted = locks[i] ? 1 : 0;
        if (instant) s.closed = s.wanted;
      });
    },
    write(drive: number, blocked: boolean) {
      if (writing) next = { drive, blocked };
      else writing = { drive, blocked, time: 0 };
    },
    resize(w: number, h: number, pixelRatio: number) {
      width = w;
      height = h;
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(w, h, false);
    },
    /** Zeichnet ein Bild und meldet, ob noch etwas in Bewegung ist. */
    render(dt: number): boolean {
      let moving = false;
      for (const s of slots) {
        if (s.closed === s.wanted) continue;
        s.closed = clamp(s.closed + Math.sign(s.wanted - s.closed) * dt * 2.2);
        moving = true;
      }
      if (writing) {
        // Wartet schon der nächste Versuch, läuft der aktuelle schneller aus.
        writing.time += dt * (next ? 2.5 : 1);
        if (writing.time >= WRITE_TIME) {
          writing = next && { ...next, time: 0 };
          next = null;
        }
        moving = true;
      }
      placeCubes();
      placeSlots();
      // Ein Drittel der Breite entspricht genau dem Abstand zweier Laufwerke.
      const focal = height / 2 / Math.tan(LENS / 2);
      const distance = (3 * focal * SPACING) / width;
      const target = new Vector3(0, 4.05, 0);
      placeCamera(camera, { azimuth: 0, elevation: 25 * deg, target }, { distance, x: 0, y: 0 }, width, height);
      renderer.render(scene, camera);
      return moving;
    },
    dispose: () => renderer.dispose(),
  };
}
