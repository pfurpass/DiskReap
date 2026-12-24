import { Check, LockKeyhole, RotateCcw, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { DiskOption } from "../components/DiskParts";
import { JobPanel } from "../components/JobPanel";
import { Badge, Button, PageHeader, Panel } from "../components/ui";
import { type Messages, useI18n } from "../lib/i18n";
import { diskRef, imageRef, listImages } from "../lib/engine";
import { type BackupImage, sampleImages, toBackupImage } from "../lib/sampleImages";
import { createJob } from "../lib/simulation";
import type { Disk } from "../lib/types";
import type { JobControls } from "../lib/useJob";

function blocked(disk: Disk, image: BackupImage, t: Messages): string | undefined {
  if (disk.lock === "boot_medium") return t.blocked.boot;
  if (disk.lock) return t.blocked.locked;
  if (disk.path === image.info?.diskPath) return t.blocked.holdsImage;
  if (disk.inUse) return t.blocked.inUse;
  if (disk.sizeBytes < image.sourceBytes) return t.blocked.tooSmall;
  return undefined;
}

export function Restore({
  disks,
  controls,
  live,
  visible,
}: {
  disks: Disk[];
  controls: JobControls;
  live: boolean;
  visible: boolean;
}) {
  const { t, format } = useI18n();
  /** Echte Images; `null`, solange die Suche läuft. */
  const [found, setFound] = useState<BackupImage[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [imageId, setImageId] = useState<string | null>(live ? null : sampleImages[0].id);
  const [passphrase, setPassphrase] = useState("");
  const [targetPath, setTargetPath] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  const { job, running, start, startReal } = controls;
  // `disks` ist nach jedem An- und Abstecken neu, dann wird auch neu gesucht.
  const idle = job === null;
  useEffect(() => {
    if (!live || !visible || !idle) return;
    let current = true;
    setFound(null);
    // Unter demselben Pfad kann jetzt ein anderes Laufwerk stecken.
    setConfirmed(false);
    listImages().then(
      (list) => {
        if (!current) return;
        setFound(list.map(toBackupImage));
        setListError(null);
      },
      (e: unknown) => {
        if (!current) return;
        setFound([]);
        setListError(typeof e === "object" && e !== null && "detail" in e ? String(e.detail) : String(e));
      },
    );
    return () => {
      current = false;
    };
  }, [live, visible, idle, disks]);

  const images = live ? (found ?? []) : sampleImages;
  const image = images.find((i) => i.id === imageId);
  const target = image && disks.find((d) => d.path === targetPath && !blocked(d, image, t));
  const needsPassphrase = live && !!image?.encrypted;
  const ready = !!target && confirmed && (!needsPassphrase || passphrase !== "");

  // Jede neue Auswahl muss neu bestätigt werden.
  function select(change: () => void) {
    change();
    setConfirmed(false);
  }

  function verifyImage() {
    if (!image) return;
    if (image.info) {
      startReal("verify", (m) => m.restore.verifyTitle(image.name(m)), { kind: "verify", image: imageRef(image.info) });
      return;
    }
    start(
      createJob("verify", (m) => m.restore.verifyTitle(image.name(m)), [
        { label: (m) => m.restore.readManifest, bytes: image.storedBytes * 0.05 },
        { label: (m) => m.restore.hash, bytes: image.storedBytes * 0.95 },
      ]),
    );
  }

  function restoreImage() {
    if (!image || !target || !ready) return;
    if (image.info) {
      startReal("restore", (m) => m.backup.jobTitle(image.name(m), target.model || m.unknownDrive), {
        kind: "restore",
        image: imageRef(image.info),
        target: diskRef(target),
        passphrase: image.encrypted ? passphrase : null,
      });
      setPassphrase("");
      setConfirmed(false);
      return;
    }
    const share = image.dataBytes / image.partitions.length;
    start(
      createJob(
        "restore",
        (m) => m.backup.jobTitle(image.name(m), target.model || m.unknownDrive),
        image.partitions.map((name) => ({ label: (m: Messages) => m.restore.stepWrite(name), bytes: share })),
      ),
    );
    setConfirmed(false);
  }

  if (job && job.kind !== "backup") {
    return (
      <>
        <PageHeader title={t.restore.title} description={running ? t.job.canLeave : t.job.ended} />
        <JobPanel controls={controls} />
      </>
    );
  }

  return (
    <>
      <PageHeader title={t.restore.title} description={t.restore.description}>
        {!live && <Badge tone="warn">{t.restore.samples}</Badge>}
        <Button onClick={verifyImage} disabled={running || !image}>
          <ShieldCheck className="size-4" /> {live ? t.restore.verifyReal : t.restore.verify}
        </Button>
      </PageHeader>

      <h2 className="mb-2 font-medium">{t.restore.image}</h2>
      {listError && (
        <p role="alert" className="mb-2 text-bad">
          {t.restore.listError} {listError}
        </p>
      )}
      <Panel className="overflow-hidden">
        {images.length === 0 && (
          <p role="status" className="px-4 py-6 text-soft">
            {found === null ? t.restore.searching : t.restore.none}
          </p>
        )}
        {images.map((i) => {
          const selected = i.id === imageId;
          return (
            <button
              key={i.id}
              type="button"
              aria-pressed={selected}
              disabled={running}
              onClick={() => select(() => { setImageId(i.id); setPassphrase(""); })}
              className={`flex w-full items-center gap-4 border-b border-line px-4 py-3 text-left transition-colors duration-150 -outline-offset-2! last:border-0 ${
                selected ? "bg-raised" : "enabled:hover:bg-raised/50"
              }`}
            >
              <span
                className={`grid size-5 shrink-0 place-items-center rounded-full border ${
                  selected ? "border-ink bg-ink text-canvas" : "border-line-strong"
                }`}
              >
                {selected && <Check className="size-3" strokeWidth={3} />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 font-medium">
                  <span className="truncate">{i.name(t)}</span>
                  {i.encrypted && <LockKeyhole className="size-3.5 shrink-0 text-soft" aria-label={t.restore.encrypted} />}
                </span>
                <span className="block truncate text-[13px] text-faint">
                  {i.info ? t.restore.on(i.info.partition.path) : i.sourceModel}, {i.partitions.join(", ")}
                </span>
              </span>
              <span className="data shrink-0 text-xs text-soft">{format.dateTime(i.created)}</span>
              <span className="data w-20 shrink-0 text-right font-medium">{format.bytes(i.storedBytes)}</span>
            </button>
          );
        })}
      </Panel>

      <h2 className="mb-2 mt-6 font-medium">{t.restore.target}</h2>
      <div className="flex flex-col gap-2">
        {disks.map((d) => (
          <DiskOption
            key={d.path}
            disk={d}
            selected={d.path === target?.path}
            blockedReason={image && blocked(d, image, t)}
            disabled={running || !image}
            onSelect={() => select(() => setTargetPath(d.path))}
          />
        ))}
      </div>

      {needsPassphrase && (
        <label className="mt-6 block">
          <span className="font-medium">{t.backup.passphrase}</span>
          <input
            type="password"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            autoComplete="off"
            className="data mt-2 h-9 w-full rounded-md border border-line-strong bg-canvas px-3"
          />
        </label>
      )}

      <div className="mt-5 flex items-center justify-between gap-6">
        <label className={`flex items-center gap-3 ${target ? "" : "text-faint"}`}>
          {target && (
            <input
              type="checkbox"
              checked={confirmed}
              disabled={running}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="size-4 accent-ink"
            />
          )}
          {target ? (
            <span>
              {t.restore.confirm(target.model || t.unknownDrive)}{" "}
              <span className="data text-xs">{target.path}</span>
            </span>
          ) : (
            t.restore.chooseTarget
          )}
        </label>
        <Button variant="primary" onClick={restoreImage} disabled={!ready || running}>
          <RotateCcw className="size-4" /> {live ? t.restore.startReal : t.restore.start}
        </Button>
      </div>
    </>
  );
}
