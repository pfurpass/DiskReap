import type { Text } from "./i18n";

// Das Modell eines Vorgangs und die Simulation dafür. Auf dem Live-Stick kommt der
// Fortschritt aus der Rust-Engine (engine.ts), überall sonst aus `advance`. Die
// Simulation liest und schreibt nichts.

export type JobKind = "backup" | "verify" | "restore";
export type JobState = "running" | "done" | "cancelled" | "failed";

export interface JobStep {
  label: Text;
  bytes: number;
  /** Farbe des Abschnitts im Fortschrittsbalken. */
  color?: string;
  /** Prüfung statt Übertragung von Daten. Zählt nicht zur verarbeiteten Menge. */
  check?: boolean;
  /** Die Menge ist nur geschätzt und wird nicht angezeigt. */
  estimated?: boolean;
}

export interface Job {
  kind: JobKind;
  title: Text;
  steps: JobStep[];
  state: JobState;
  doneBytes: number;
  totalBytes: number;
  bytesPerSecond: number;
  elapsedMs: number;
  /** Messpunkte der letzten Sekunden im laufenden Schritt, für Durchsatz und Restzeit. */
  samples?: { step: number; ms: number; bytes: number }[];
  /** Echter Vorgang der Engine statt einer Simulation. */
  real?: boolean;
  /** Abbruch ist angefordert, die Engine räumt noch auf. */
  cancelling?: boolean;
  /** Nur bei "failed". */
  error?: Text;
}

export interface StepResult {
  job: Job;
  /** Indizes der Schritte, die in diesem Takt fertig wurden. */
  finishedSteps: number[];
}

/** Jede Simulation dauert ungefähr so lange, unabhängig von der Datenmenge. */
export const SIMULATED_SECONDS = 40;
const BASE_SPEED: Record<JobKind, number> = { backup: 1.18e9, verify: 2.4e9, restore: 0.96e9 };

export function createJob(kind: JobKind, title: Text, steps: JobStep[]): Job {
  return {
    kind,
    title,
    steps,
    state: "running",
    doneBytes: 0,
    totalBytes: Math.max(1, steps.reduce((sum, s) => sum + s.bytes, 0)),
    bytesPerSecond: BASE_SPEED[kind],
    elapsedMs: 0,
  };
}

export function currentStep(job: Job): number {
  let end = 0;
  for (let i = 0; i < job.steps.length; i++) {
    end += job.steps[i].bytes;
    if (job.doneBytes < end) return i;
  }
  return job.steps.length - 1;
}

export function progress(job: Job): number {
  return job.doneBytes / job.totalBytes;
}

/** Um diesen Faktor läuft die Simulation schneller als ein echter Job. */
export function timeLapse(job: Job): number {
  return Math.max(1, job.totalBytes / BASE_SPEED[job.kind] / SIMULATED_SECONDS);
}

/** Restzeit eines echten Jobs bei aktuellem Durchsatz. */
export function etaSeconds(job: Job): number {
  return (job.totalBytes - job.doneBytes) / Math.max(1, job.bytesPerSecond);
}

/** Rückt den Job um `deltaMs` echte Zeit vor. */
export function advance(job: Job, deltaMs: number): StepResult {
  if (job.state !== "running" || job.real) return { job, finishedSteps: [] };

  const elapsedMs = job.elapsedMs + deltaMs;
  // Leichte, reproduzierbare Schwankung, damit die Anzeige lebendig wirkt.
  const wave = 1 + 0.07 * Math.sin(elapsedMs / 900) + 0.04 * Math.sin(elapsedMs / 310);
  const bytesPerSecond = BASE_SPEED[job.kind] * wave;
  const doneBytes = Math.min(
    job.totalBytes,
    job.doneBytes + bytesPerSecond * (deltaMs / 1000) * timeLapse(job),
  );
  const finished = doneBytes >= job.totalBytes;
  const next: Job = {
    ...job,
    elapsedMs,
    bytesPerSecond,
    doneBytes,
    state: finished ? "done" : "running",
  };

  const before = currentStep(job);
  const after = finished ? job.steps.length : currentStep(next);
  const finishedSteps: number[] = [];
  for (let i = before; i < after; i++) finishedSteps.push(i);
  return { job: next, finishedSteps };
}
