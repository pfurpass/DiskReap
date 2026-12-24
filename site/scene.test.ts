import { PerspectiveCamera, Vector3 } from "three";
import { expect, test } from "vitest";
import { fitView } from "./scene";

test("das Laufwerk füllt den freien Bereich, ohne ihn zu verlassen", () => {
  const [width, height] = [1360, 756];
  const region = { left: 560, top: 28, right: 1332, bottom: 660 };
  const fit = fitView(0, region, width, height);
  // Gegenprobe mit der Kamera von three.js statt mit der eigenen Projektion.
  const camera = new PerspectiveCamera(26, width / height, 1, 2200);
  const [az, el] = [(36 * Math.PI) / 180, (42 * Math.PI) / 180];
  const target = new Vector3(5.5, 0, 0);
  camera.position
    .set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))
    .multiplyScalar(fit.distance)
    .add(target);
  camera.lookAt(target);
  camera.setViewOffset(width, height, -fit.x, -fit.y, width, height);
  camera.updateMatrixWorld();
  const xs: number[] = [];
  const ys: number[] = [];
  for (const x of [-28.7, 39.7])
    for (const y of [-0.95, 0.95])
      for (const z of [-11.6, 11.6]) {
        const p = new Vector3(x, y, z).project(camera);
        xs.push(((p.x + 1) / 2) * width);
        ys.push(((1 - p.y) / 2) * height);
      }
  expect(Math.min(...xs)).toBeGreaterThan(region.left - 1);
  expect(Math.max(...xs)).toBeLessThan(region.right + 1);
  expect(Math.min(...ys)).toBeGreaterThan(region.top - 1);
  expect(Math.max(...ys)).toBeLessThan(region.bottom + 1);
  const used = Math.max((Math.max(...xs) - Math.min(...xs)) / 772, (Math.max(...ys) - Math.min(...ys)) / 632);
  expect(used).toBeGreaterThan(0.99);
});
