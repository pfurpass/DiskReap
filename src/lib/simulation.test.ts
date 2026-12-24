import { expect, test } from "vitest";
import { createFormat, formatDuration } from "./format";
import { initialLang } from "./i18n";
import { SIMULATED_SECONDS, advance, createJob, progress } from "./simulation";

const steps = [
  { label: () => "A", bytes: 200e9 },
  { label: () => "B", bytes: 300e9 },
];

test("Job läuft monoton bis genau 100 % und meldet jeden Schritt", () => {
  let job = createJob("backup", () => "Test", steps);
  const finished: number[] = [];
  let ticks = 0;
  while (job.state === "running" && ticks < 10_000) {
    const result = advance(job, 100);
    expect(result.job.doneBytes).toBeGreaterThan(job.doneBytes);
    job = result.job;
    finished.push(...result.finishedSteps);
    ticks++;
  }
  expect(progress(job)).toBe(1);
  expect(finished).toEqual([0, 1]);
  expect(ticks / 10).toBeGreaterThan(SIMULATED_SECONDS * 0.8);
  expect(ticks / 10).toBeLessThan(SIMULATED_SECONDS * 1.2);
});

test("abgebrochener Job bleibt stehen", () => {
  const job = { ...createJob("restore", () => "Test", steps), state: "cancelled" as const };
  expect(advance(job, 100).job).toBe(job);
});

test("Formatierung", () => {
  expect(createFormat("de").bytes(30_765_219_840)).toBe("30,8 GB");
  expect(createFormat("en").bytes(30_765_219_840)).toBe("30.8 GB");
  expect(formatDuration(61)).toBe("1:01");
});

test("Startsprache: gespeicherte Wahl vor Systemsprache, sonst Englisch", () => {
  expect(initialLang("en", "de-DE")).toBe("en");
  expect(initialLang(null, "de-AT")).toBe("de");
  expect(initialLang("kaputt", "fr-FR")).toBe("en");
});
