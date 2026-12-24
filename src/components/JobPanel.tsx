import { Check, X } from "lucide-react";
import { formatDuration } from "../lib/format";
import { targetTouched } from "../lib/engine";
import { useI18n } from "../lib/i18n";
import { type Job, currentStep, etaSeconds, progress, timeLapse } from "../lib/simulation";
import type { JobControls } from "../lib/useJob";
import { Badge, Button, Panel } from "./ui";

/** Anteil 0 bis 1, zu dem jeder Schritt erledigt ist. */
function stepFractions(job: Job): number[] {
  let start = 0;
  return job.steps.map((s) => {
    const fraction = Math.min(1, Math.max(0, (job.doneBytes - start) / s.bytes));
    start += s.bytes;
    return fraction;
  });
}

export function JobPanel({ controls }: { controls: JobControls }) {
  const { t, format } = useI18n();
  const { job, cancel, reset } = controls;
  if (!job) return null;
  const percent = Math.floor(progress(job) * 100);
  const running = job.state === "running";
  const active = currentStep(job);
  const fractions = stepFractions(job);
  // Die Prüfung liest das Image noch einmal. Zusammengezählt sähe es nach mehr Daten aus.
  const group = job.steps.map((s, i) => ({ ...s, done: s.bytes * fractions[i] })).filter((s) => !s.check === !job.steps[active].check);
  const groupDone = group.reduce((sum, s) => sum + s.done, 0);
  const groupTotal = group.reduce((sum, s) => sum + s.bytes, 0);
  const stats = [
    [t.job.throughput, running ? format.integer(job.bytesPerSecond / 1e6) : "–", "MB/s"],
    [t.job.eta, running && job.bytesPerSecond > 0 ? formatDuration(etaSeconds(job)) : "–", "min"],
    [t.job.processed, format.bytes(groupDone), `${t.job.of} ${format.bytes(groupTotal)}`],
  ];

  return (
    <Panel className="p-6">
      <div className="flex items-start justify-between gap-6">
        <div className="min-w-0">
          <h2 role="status" className="text-base font-semibold">
            {job.real && job.state === "done" ? t.job.realDone : t.job[job.state]}
          </h2>
          <p className="truncate text-soft">{job.title(t)}</p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {!job.real && (
            <Badge tone="warn" title={t.job.simulationHint}>
              {t.job.simulation} {Math.round(timeLapse(job))}×
            </Badge>
          )}
          {running ? (
            <Button variant="danger" onClick={cancel} disabled={job.cancelling}>
              <X className="size-4" /> {job.cancelling ? t.job.cancelling : t.job.cancel}
            </Button>
          ) : (
            <Button onClick={reset}>{t.job.close}</Button>
          )}
        </div>
      </div>

      {job.error && (
        <p role="alert" className="mt-5 break-words rounded-lg border border-bad/40 bg-bad/10 px-4 py-3 text-bad">
          {job.error(t)}
        </p>
      )}
      {!running && job.state !== "done" && targetTouched(job) && (
        <p className="mt-3 text-warn">{t.job.restoreIncomplete}</p>
      )}

      <div className="mt-7 flex items-end justify-between gap-8">
        <p className="data text-5xl font-medium leading-none tracking-tighter">
          {percent}
          <span className="ml-1 text-2xl text-faint">%</span>
        </p>
        <dl className="flex gap-10">
          {stats.map(([name, value, unit]) => (
            <div key={name} className="min-w-24">
              <dt className="text-[13px] text-faint">{name}</dt>
              <dd className="data mt-0.5 whitespace-nowrap text-lg">
                {value} <span className="text-xs text-soft">{unit}</span>
              </dd>
            </div>
          ))}
        </dl>
      </div>

      {/* Jeder Schritt ist ein Abschnitt, proportional zu seiner Datenmenge. */}
      <div
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={job.title(t)}
        className="mt-5 flex h-3 gap-0.5 overflow-hidden rounded-sm"
      >
        {job.steps.map((s, i) => (
          <div
            key={i}
            style={{ flex: `${s.bytes} 1 0`, minWidth: 6 }}
            className="relative overflow-hidden bg-line"
          >
            <div
              className="absolute inset-0 origin-left"
              style={{ background: s.color ?? "var(--color-ink)", transform: `scaleX(${fractions[i]})` }}
            />
          </div>
        ))}
      </div>

      <ol className="mt-5">
        {job.steps.map((s, i) => {
          const done = fractions[i] >= 1;
          const current = running && i === active;
          return (
            <li
              key={i}
              className={`flex h-9 items-center gap-3 border-t border-line ${done || current ? "" : "text-faint"}`}
            >
              <span className="grid size-4 place-items-center">
                {done ? (
                  <Check className="size-4 text-good" />
                ) : (
                  <span className="size-2 rounded-[2px]" style={{ background: s.color ?? "var(--color-ink)" }} />
                )}
              </span>
              <span className={`flex-1 truncate ${current ? "font-medium" : ""}`}>{s.label(t)}</span>
              <span className="data text-xs">
                {current ? `${Math.floor(fractions[i] * 100)} %` : s.estimated ? "–" : format.bytes(s.bytes)}
              </span>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}
