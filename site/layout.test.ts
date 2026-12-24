import { expect, test } from "vitest";
import disks from "./demo/disks.json";
import { COLUMNS, IMAGE_CELLS, ROWS, buildCells, imageSlot, partitions, wordCells } from "./layout";

test("1000 Zellen, 426 belegt, jede Position genau einmal", () => {
  const cells = buildCells();
  expect(cells).toHaveLength(COLUMNS * ROWS);
  expect(new Set(cells.map((c) => `${c.x}/${c.z}`)).size).toBe(1000);
  expect(cells.filter((c) => c.used)).toHaveLength(426);
});

test("das Image füllt alle 231 Plätze lückenlos", () => {
  const slots = Array.from({ length: 426 }, (_, i) => imageSlot(i, 426));
  expect(IMAGE_CELLS).toBe(231);
  expect(new Set(slots.map((s) => s.slot)).size).toBe(231);
  expect(new Set(slots.map((s) => `${s.x}/${s.y}/${s.z}`)).size).toBe(231);
});

test("Zahlen passen zu den Beispieldaten der App", () => {
  disks[0].partitions.forEach((p, i) => {
    expect(Math.abs(partitions[i].cells - p.sizeBytes / 1e9)).toBeLessThan(1);
    expect(Math.abs(partitions[i].used - p.usedBytes / 1e9)).toBeLessThan(1);
  });
  expect(Math.abs(partitions[4].cells - disks[0].unallocatedBytes / 1e9)).toBeLessThan(1);
});

test("der Schriftzug besteht einzeilig und zweizeilig aus denselben 426 Würfeln", () => {
  const used = partitions.reduce((sum, p) => sum + p.used, 0);
  for (const lines of [["DISKREAP_"], ["DISK", "REAP_"]]) {
    const { cells, width, height } = wordCells(lines);
    expect(cells).toHaveLength(used);
    expect(new Set(cells.map((c) => `${c.x}/${c.y}/${c.z}`)).size).toBe(used);
    expect(Math.max(...cells.map((c) => c.x)) * 2 + 1).toBe(width);
    expect(Math.max(...cells.map((c) => c.y)) * 2 + 1).toBe(height);
  }
});
