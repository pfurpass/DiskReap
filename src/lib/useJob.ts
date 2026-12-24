import { useCallback, useEffect, useRef, useState } from "react";
import { applyEvent, cancelJob, startJob, targetTouched } from "./engine";
import type { Text } from "./i18n";
import { type Job, type JobKind, advance, createJob, currentStep } from "./simulation";
import type { EngineEvent, EngineRequest, LogLevel, LogSource } from "./types";

const TICK_MS = 120;

export type AddLog = (level: LogLevel, source: LogSource, message: Text) => void;

/** Führt höchstens einen Vorgang aus, echt oder simuliert, unabhängig von der offenen Ansicht. */
export function useJob(addLog: AddLog) {
  const [job, setJob] = useState<Job | null>(null);
  // Quelle der Wahrheit für den Timer; der State dient nur der Darstellung.
  const ref = useRef<Job | null>(null);

  const update = useCallback((next: Job | null) => {
    ref.current = next;
    setJob(next);
  }, []);

  const running = job?.state === "running";
  const simulating = running && !job.real;
  useEffect(() => {
    if (!simulating) return;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const current = ref.current;
      if (!current) return;
      const result = advance(current, now - last);
      last = now;
      update(result.job);
      const { kind, steps, title } = current;
      for (const i of result.finishedSteps) {
        addLog("info", kind, (t) => t.logs.stepDone(steps[i].label(t)));
        if (i + 1 < steps.length) addLog("info", kind, (t) => `${steps[i + 1].label(t)} …`);
      }
      if (result.job.state === "done") {
        addLog("ok", kind, (t) => t.logs.jobDone(title(t)));
      }
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [simulating, addLog, update]);

  const start = useCallback(
    (next: Job) => {
      if (ref.current?.state === "running") return;
      update(next);
      addLog("info", next.kind, (t) => t.logs.jobStarted(next.title(t)));
      addLog("info", next.kind, (t) => `${next.steps[0].label(t)} …`);
    },
    [addLog, update],
  );

  /** Startet einen echten Vorgang. Nur auf dem Live-Stick, sonst lehnt die Engine ab. */
  const startReal = useCallback(
    (kind: JobKind, title: Text, request: EngineRequest) => {
      if (ref.current?.state === "running") return;
      update({ ...createJob(kind, title, [{ label: (t) => t.job.preparing, bytes: 1 }]), real: true, bytesPerSecond: 0 });
      addLog("info", kind, (t) => t.logs.realStarted(title(t)));

      let last = performance.now();
      const onEvent = (event: EngineEvent) => {
        const before = ref.current;
        if (!before || before.state !== "running") return;
        const now = performance.now();
        const next = applyEvent(before, event, now - last);
        last = now;
        update(next);

        const { steps } = next;
        const logStep = (i: number) => addLog("info", kind, (t) => `${steps[i].label(t)} …`);
        const logDone = (i: number) => addLog("info", kind, (t) => t.logs.stepDone(steps[i].label(t)));
        if (event.type === "plan") logStep(0);
        if (event.type === "progress") {
          for (let i = currentStep(before); i < event.step; i++) {
            logDone(i);
            logStep(i + 1);
          }
        }
        if (next.state === "done") addLog("ok", kind, (t) => t.logs.realDone[kind](title(t)));
        if (next.state === "cancelled") addLog("warn", kind, (t) => t.logs.jobCancelled(title(t)));
        const { error } = next;
        if (error) addLog("error", kind, (t) => t.logs.jobFailed(title(t), error(t)));
        const stopped = next.state === "cancelled" || next.state === "failed";
        if (stopped && targetTouched(next)) addLog("warn", kind, (t) => t.job.restoreIncomplete);
      };
      startJob(request, onEvent).catch((e: unknown) =>
        onEvent({ type: "failed", error: { code: "io", detail: String(e) } }),
      );
    },
    [addLog, update],
  );

  const cancel = useCallback(() => {
    const current = ref.current;
    if (current?.state !== "running") return;
    if (current.real) {
      // Beendet ist der Vorgang erst, wenn die Engine es meldet.
      update({ ...current, cancelling: true });
      void cancelJob();
      return;
    }
    update({ ...current, state: "cancelled" });
    addLog("warn", current.kind, (t) => t.logs.jobCancelled(current.title(t)));
  }, [addLog, update]);

  const reset = useCallback(() => {
    if (ref.current?.state !== "running") update(null);
  }, [update]);

  return { job, running, start, startReal, cancel, reset };
}

export type JobControls = ReturnType<typeof useJob>;
