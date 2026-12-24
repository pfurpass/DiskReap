// Reine Datenlogik der 3D-Szene: 1000 Zellen, jede steht für 1 GB.

export interface PartitionInfo {
  name: string | null;
  /** Größe und Belegung in ganzen GB, EFI ist auf 1 GB aufgerundet. */
  cells: number;
  used: number;
  color: string;
}

/** Entspricht dem ersten Laufwerk aus src-tauri/src/scanner/mock.rs. */
export const partitions: PartitionInfo[] = [
  { name: "EFI", cells: 1, used: 1, color: "#e8cf3a" },
  { name: "Root", cells: 129, used: 50, color: "#4c8dff" },
  { name: "Home", cells: 515, used: 227, color: "#9b7bff" },
  { name: "Windows", cells: 268, used: 148, color: "#2cc4d8" },
  { name: null, cells: 87, used: 0, color: "#5a5a63" },
];

export const COLUMNS = 50;
export const ROWS = 20;
/** Das Image: 11 × 3 × 7 = 231 Würfel, also 231 GB. */
export const IMAGE = { x: 11, y: 3, z: 7 } as const;
export const IMAGE_CELLS = IMAGE.x * IMAGE.y * IMAGE.z;

export interface Cell {
  x: number;
  z: number;
  partition: number;
  used: boolean;
  /** Stabiler Zufallswert 0 bis 1 für kleine Unregelmäßigkeiten. */
  random: number;
}

function hash(a: number, b: number): number {
  let h = Math.imul(a + 1, 374761393) ^ Math.imul(b + 1, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

/** Weiches Rauschen, damit belegte Bereiche Inseln bilden wie auf echten Dateisystemen. */
function noise(x: number, z: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const s = (t: number) => t * t * (3 - 2 * t);
  const fx = s(x - xi);
  const fz = s(z - zi);
  const row = (dz: number) => hash(xi, zi + dz) * (1 - fx) + hash(xi + 1, zi + dz) * fx;
  return row(0) * (1 - fz) + row(1) * fz;
}

export function buildCells(): Cell[] {
  const cells: Cell[] = [];
  let index = 0;
  partitions.forEach((p, partition) => {
    const own: (Cell & { rank: number })[] = [];
    for (let i = 0; i < p.cells; i++, index++) {
      const x = Math.floor(index / ROWS);
      const z = index % ROWS;
      const random = hash(x, z);
      own.push({ x, z, partition, used: false, random, rank: noise(x / 3.2, z / 3.2) + random * 0.22 });
    }
    // Genau `used` Zellen belegen: die mit dem höchsten Rauschwert.
    [...own].sort((a, b) => b.rank - a.rank).slice(0, p.used).forEach((c) => (c.used = true));
    cells.push(...own.map(({ rank: _, ...cell }) => cell));
  });
  return cells;
}

/** Platz des n-ten belegten Würfels im Image. Mehrere Würfel teilen sich durch die Kompression einen Platz. */
export function imageSlot(n: number, total: number) {
  const slot = Math.floor((n * IMAGE_CELLS) / total);
  const layer = IMAGE.y * IMAGE.z;
  return {
    slot,
    x: Math.floor(slot / layer),
    y: slot % IMAGE.y,
    z: Math.floor((slot % layer) / IMAGE.y),
  };
}

/* ---------- Schriftzug am Seitenende ---------- */

const FONT: Record<string, string[]> = {
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  I: ["###", ".#.", ".#.", ".#.", ".#.", ".#.", "###"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  K: ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  // Eingabe-Cursor. Mit ihm sind es drei Lagen tief genau 426 Würfel.
  _: [".....", ".....", ".....", ".....", "#####", "#####", "#####"],
};
export const WORD_DEPTH = 3;

/** Würfelpositionen des Schriftzugs, um den Ursprung zentriert und nach x sortiert. */
export function wordCells(lines: string[]) {
  const cells: { x: number; y: number; z: number }[] = [];
  let width = 0;
  lines.forEach((line, l) => {
    let left = 0;
    for (const letter of line) {
      const rows = FONT[letter];
      rows.forEach((row, y) =>
        [...row].forEach((bit, x) => {
          if (bit !== "#") return;
          for (let z = 0; z < WORD_DEPTH; z++) cells.push({ x: left + x, y: -(y + l * 9), z });
        }),
      );
      left += rows[0].length + 1;
    }
    width = Math.max(width, left - 1);
  });
  const height = lines.length * 9 - 2;
  for (const c of cells) {
    c.x -= (width - 1) / 2;
    c.y += (height - 1) / 2;
    c.z -= (WORD_DEPTH - 1) / 2;
  }
  return { cells: cells.sort((a, b) => a.x - b.x || b.y - a.y || a.z - b.z), width, height };
}
