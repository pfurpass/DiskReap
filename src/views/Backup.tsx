import { ArrowLeft, ArrowRight, Check, Play } from "lucide-react";
import { useState } from "react";
import { DiskOption } from "../components/DiskParts";
import { JobPanel } from "../components/JobPanel";
import { Button, PageHeader, Panel, Toggle } from "../components/ui";
import { type Messages, useI18n } from "../lib/i18n";
import { partitionColor, partitionName, payloadBytes } from "../lib/format";
import { backupTargets, diskRef, targetName } from "../lib/engine";
import { createJob } from "../lib/simulation";
import type { Disk } from "../lib/types";
import type { JobControls } from "../lib/useJob";

const MIN_PASSPHRASE = 8;

export type BackupStep = 0 | 1 | 2;

function targetBlocked(disk: Disk, source: Disk | undefined, t: Messages): string | undefined {
  if (disk.lock === "boot_medium") return t.blocked.boot;
  if (disk.lock) return t.blocked.locked;
  if (disk.path === source?.path) return t.blocked.isSource;
  if (backupTargets(disk).length === 0) return t.blocked.noTarget;
  return undefined;
}

function Stepper({
  step,
  steps,
  onStep,
}: {
  step: BackupStep;
  steps: { title: string; value: string; done: boolean; reachable: boolean }[];
  onStep: (step: BackupStep) => void;
}) {
  return (
    <ol className="mb-5 grid grid-cols-3 gap-3">
      {steps.map((s, i) => {
        const active = i === step;
        return (
          <li key={s.title}>
            <button
              type="button"
              aria-current={active ? "step" : undefined}
              disabled={!s.reachable}
              onClick={() => onStep(i as BackupStep)}
              className={`flex w-full items-center gap-3 border-t-2 pt-3 text-left transition-colors duration-150 ${
                active ? "border-ink" : s.done ? "border-faint" : "border-line"
              }`}
            >
              <span
                className={`data grid size-6 shrink-0 place-items-center rounded-full text-xs font-medium ${
                  active ? "bg-ink text-canvas" : "bg-raised text-soft"
                }`}
              >
                {s.done && !active ? <Check className="size-3.5" /> : i + 1}
              </span>
              <span className="min-w-0">
                <span className={`block font-medium ${active ? "" : "text-soft"}`}>{s.title}</span>
                <span className="block truncate text-[13px] text-faint">{s.value}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export function Backup({
  disks,
  sourcePath,
  onSourceChange,
  step,
  onStep,
  controls,
  live,
}: {
  disks: Disk[];
  sourcePath: string | null;
  onSourceChange: (path: string) => void;
  step: BackupStep;
  onStep: (step: BackupStep) => void;
  controls: JobControls;
  /** Auf dem Live-Stick arbeitet die Engine, sonst läuft eine Simulation. */
  live: boolean;
}) {
  const { t, format } = useI18n();
  const [targetPath, setTargetPath] = useState<string | null>(null);
  const [level, setLevel] = useState(6);
  const [verify, setVerify] = useState(true);
  const [encrypt, setEncrypt] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  const [repeated, setRepeated] = useState("");

  const { job, running, start, startReal } = controls;
  const source = disks.find((d) => d.path === sourcePath && d.lock !== "boot_medium" && !(live && d.inUse));
  const target = disks.find((d) => backupTargets(d).some((p) => p.path === targetPath) && !targetBlocked(d, source, t));
  const partition = target?.partitions.find((p) => p.path === targetPath);
  const optionsValid = !encrypt || (passphrase.length >= MIN_PASSPHRASE && passphrase === repeated);

  function clearPassphrase() {
    setPassphrase("");
    setRepeated("");
  }
  // Fällt eine Auswahl weg, etwa nach dem Neueinlesen, geht es zum passenden Schritt zurück.
  const current: BackupStep = !source ? 0 : !target && step === 2 ? 1 : step;

  if (job?.kind === "backup") {
    return (
      <>
        <PageHeader title={t.backup.title} description={running ? t.job.canLeave : t.job.ended} />
        <JobPanel controls={controls} />
      </>
    );
  }

  function startBackup() {
    if (!source || !target || !partition) return;
    const title = (m: Messages) => m.backup.jobTitle(source.model || m.unknownDrive, target.model || m.unknownDrive);
    if (live) {
      startReal("backup", title, {
        kind: "backup",
        source: diskRef(source),
        target: { path: partition.path, uuid: partition.uuid },
        level,
        verify,
        passphrase: encrypt ? passphrase : null,
      });
      clearPassphrase();
      return;
    }
    const images = source.partitions.length
      ? source.partitions.map((p) => ({
          label: (m: Messages) => m.backup.stepSave(partitionName(p)),
          bytes: p.usedBytes ?? p.sizeBytes,
          color: partitionColor(p),
        }))
      : [{ label: (m: Messages) => m.backup.stepSave(source.path), bytes: source.sizeBytes }];
    const checks = verify ? [{ label: (m: Messages) => m.backup.verify, bytes: payloadBytes(source) * 0.25, check: true }] : [];
    start(createJob("backup", title, [...images, ...checks]));
    clearPassphrase();
  }

  return (
    <>
      <PageHeader title={t.backup.title} description={t.backup.description} />
      <Stepper
        step={current}
        onStep={onStep}
        steps={[
          { title: t.backup.source, value: source ? source.model || t.unknownDrive : t.backup.sourceHint, done: !!source, reachable: true },
          { title: t.backup.target, value: target ? target.model || t.unknownDrive : t.backup.targetHint, done: !!target, reachable: !!source },
          {
            title: t.backup.options,
            value: `zstd ${level}${verify ? ", SHA-256" : ""}${encrypt ? `, ${t.backup.encrypted}` : ""}`,
            done: false,
            reachable: !!source && !!target,
          },
        ]}
      />

      {current === 0 && (
        <div className="flex flex-col gap-2">
          {disks.map((d) => (
            <DiskOption
              key={d.path}
              disk={d}
              selected={d.path === source?.path}
              blockedReason={d.lock === "boot_medium" ? t.blocked.boot : live && d.inUse ? t.blocked.inUse : undefined}
              onSelect={() => onSourceChange(d.path)}
            />
          ))}
        </div>
      )}

      {current === 1 && (
        <div className="flex flex-col gap-2">
          <p className="mb-1 text-soft">{t.backup.targetHelp}</p>
          {disks.flatMap((d) => {
            const blockedReason = targetBlocked(d, source, t);
            if (blockedReason) return [<DiskOption key={d.path} disk={d} selected={false} blockedReason={blockedReason} onSelect={() => {}} />];
            return backupTargets(d).map((p) => (
              <DiskOption
                key={p.path}
                disk={d}
                note={t.backup.targetNote(targetName(p))}
                selected={p.path === partition?.path}
                onSelect={() => setTargetPath(p.path)}
              />
            ));
          })}
        </div>
      )}

      {current === 2 && source && target && (
        <Panel className="grid grid-cols-[1fr_20rem]">
          <div className="flex flex-col gap-6 p-6">
            <label className="block">
              <span className="flex items-baseline justify-between">
                <span className="font-medium">{t.backup.compression}</span>
                <span className="data">
                  {t.backup.level} {level}
                </span>
              </span>
              <input
                type="range"
                min={1}
                max={19}
                value={level}
                onChange={(e) => setLevel(Number(e.target.value))}
                className="mt-3 w-full accent-ink"
              />
              <span className="flex justify-between text-[13px] text-faint">
                <span>{t.backup.faster}</span>
                <span>{t.backup.smaller}</span>
              </span>
            </label>
            <Toggle
              checked={verify}
              onChange={setVerify}
              label={t.backup.verify}
              hint={t.backup.verifyHint}
            />
            <Toggle
              checked={encrypt}
              onChange={(on) => {
                setEncrypt(on);
                if (!on) clearPassphrase();
              }}
              label={t.backup.encrypt}
              hint={t.backup.encryptHint}
            />
            {encrypt && (
              <div>
                <span className="font-medium">{t.backup.passphrase}</span>
                <input
                  type="password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  autoComplete="new-password"
                  aria-label={t.backup.passphrase}
                  aria-describedby="passphrase-hint"
                  className="data mt-2 h-9 w-full rounded-md border border-line-strong bg-canvas px-3"
                />
                <span id="passphrase-hint" className="mt-1 block text-[13px] text-faint">
                  {t.backup.passphraseHint(MIN_PASSPHRASE)}
                </span>
                <span className="mt-4 block font-medium">{t.backup.repeat}</span>
                <input
                  type="password"
                  value={repeated}
                  onChange={(e) => setRepeated(e.target.value)}
                  autoComplete="new-password"
                  aria-label={t.backup.repeat}
                  className="data mt-2 h-9 w-full rounded-md border border-line-strong bg-canvas px-3"
                />
                {repeated !== "" && repeated !== passphrase && (
                  <span role="status" className="mt-1 block text-[13px] text-warn">
                    {t.backup.mismatch}
                  </span>
                )}
              </div>
            )}
          </div>

          <dl className="flex flex-col gap-4 border-l border-line p-6">
            {[
              { name: t.backup.source, disk: source, path: source.path },
              { name: t.backup.target, disk: target, path: partition?.path },
            ].map(({ name, disk, path }) => (
              <div key={name}>
                <dt className="text-[13px] text-faint">{name}</dt>
                <dd className="truncate font-medium">{disk.model || t.unknownDrive}</dd>
                <dd className="data text-xs text-soft">{path}</dd>
              </div>
            ))}
            <div>
              <dt className="text-[13px] text-faint">{t.backup.amount}</dt>
              <dd className="data text-lg">{format.bytes(payloadBytes(source))}</dd>
            </div>
          </dl>
        </Panel>
      )}

      <div className="mt-5 flex items-center justify-between">
        {current > 0 ? (
          <Button variant="ghost" onClick={() => onStep((current - 1) as BackupStep)}>
            <ArrowLeft className="size-4" /> {t.backup.back}
          </Button>
        ) : (
          <span />
        )}
        {current < 2 ? (
          <Button
            variant="primary"
            disabled={current === 0 ? !source : !target}
            onClick={() => onStep((current + 1) as BackupStep)}
          >
            {t.backup.next} <ArrowRight className="size-4" />
          </Button>
        ) : (
          <Button variant="primary" disabled={!optionsValid || running} onClick={startBackup}>
            <Play className="size-4" /> {live ? t.backup.startReal : t.backup.start}
          </Button>
        )}
      </div>
    </>
  );
}
