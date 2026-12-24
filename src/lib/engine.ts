import { Channel, invoke } from "@tauri-apps/api/core";
import { partitionName } from "./format";
import type { Text } from "./i18n";
import type { Job, JobStep } from "./simulation";
import type { Disk, EngineError, EngineEvent, EngineRequest, EngineStep, ImageInfo, Partition } from "./types";

/** Dateisysteme, auf die die Engine ein Backup schreiben kann. FAT32 endet bei 4 GB je Datei. */
const TARGET_FILESYSTEMS = ["ext2", "ext3", "ext4", "xfs", "btrfs", "f2fs", "ntfs", "exfat"];

export function backupTargets(disk: Disk): Partition[] {
  return disk.partitions.filter((p) => TARGET_FILESYSTEMS.includes(p.filesystem ?? "") && !p.isEfi);
}

export const diskRef = ({ path, model, serial, sizeBytes }: Disk) => ({ path, model, serial, sizeBytes });
export const imageRef = ({ partition, folder }: ImageInfo) => ({ partition, folder });
export const targetName = (p: Partition) => `${partitionName(p)}, ${p.filesystem}`;

export const listImages = () => invoke<ImageInfo[]>("list_images");
export const cancelJob = () => invoke("cancel_job");

export function startJob(request: EngineRequest, onEvent: (event: EngineEvent) => void) {
  const channel = new Channel<EngineEvent>();
  channel.onmessage = onEvent;
  return invoke("start_job", { request, onEvent: channel });
}

const STEP_COLORS = ["var(--color-fs-ext4)", "var(--color-fs-home)", "var(--color-fs-ntfs)", "var(--color-fs-other)"];

/** Über diese Zeit wird der Durchsatz gemittelt, damit er nicht springt. */
const SPEED_WINDOW_MS = 30_000;

function toJobStep(step: EngineStep, index: number): JobStep {
  const label: Record<EngineStep["kind"], Text> = {
    save: (t) => t.backup.stepSave(step.name),
    check: (t) => t.backup.verify,
    table: (t) => t.restore.stepTable,
    write: (t) => t.restore.stepWrite(step.name),
  };
  const data = step.kind === "save" || step.kind === "write";
  return {
    label: label[step.kind],
    bytes: Math.max(1, step.bytes),
    color: data ? STEP_COLORS[index % STEP_COLORS.length] : undefined,
    check: step.kind === "check",
    // Beim Backup steht die Größe des Images erst nach dem Schreiben fest.
    estimated: step.kind === "check" && index > 0,
  };
}

/** Hat ein Restore das Ziel schon verändert? Schritt 0 ist die Prüfung des Images. */
export const targetTouched = (job: Job) =>
  !!job.real && job.kind === "restore" && job.steps.length > 1 && job.doneBytes >= job.steps[0].bytes;

const sum = (steps: JobStep[]) => steps.reduce((total, s) => total + s.bytes, 0);

export function errorText({ code, detail }: EngineError): Text {
  return (t) => (detail ? `${t.engineError[code]} (${detail})` : t.engineError[code]);
}

/** Überträgt ein Ereignis der Engine auf den Vorgang. `deltaMs` ist die Zeit seit dem letzten. */
export function applyEvent(job: Job, event: EngineEvent, deltaMs: number): Job {
  switch (event.type) {
    case "plan": {
      const steps = event.steps.map(toJobStep);
      return { ...job, steps, doneBytes: 0, totalBytes: sum(steps), bytesPerSecond: 0 };
    }
    case "progress": {
      const steps = job.steps.map((s, i) => (i === event.step ? { ...s, bytes: Math.max(1, event.total), estimated: false } : s));
      const doneBytes = sum(steps.slice(0, event.step)) + Math.min(steps[event.step].bytes, event.done);
      const elapsedMs = job.elapsedMs + deltaMs;
      const now = { step: event.step, ms: elapsedMs, bytes: event.done };
      // Lesen, Schreiben und Prüfen sind verschieden schnell: je Schritt neu messen.
      const samples = [...(job.samples ?? []), now].filter(
        (p) => p.step === event.step && elapsedMs - p.ms <= SPEED_WINDOW_MS,
      );
      const { ms, bytes } = samples[0];
      const bytesPerSecond = elapsedMs - ms >= 1000 ? ((event.done - bytes) / (elapsedMs - ms)) * 1000 : job.bytesPerSecond;
      return { ...job, steps, doneBytes, totalBytes: sum(steps), bytesPerSecond, elapsedMs, samples };
    }
    case "finished":
      return { ...job, state: "done", doneBytes: job.totalBytes };
    case "failed":
      return event.error.code === "cancelled"
        ? { ...job, state: "cancelled" }
        : { ...job, state: "failed", error: errorText(event.error) };
  }
}
