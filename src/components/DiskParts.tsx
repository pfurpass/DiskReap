import { Check, HardDrive, Lock, MemoryStick, Usb } from "lucide-react";
import { useI18n } from "../lib/i18n";
import type { Disk, LockReason } from "../lib/types";
import { PartitionBar } from "./PartitionBar";
import { Badge } from "./ui";

const lockLabel: Record<LockReason, string> = {
  boot_medium: "BOOT/LOCKED",
  boot_medium_unknown: "LOCKED",
  read_only: "READ-ONLY",
};

export function LockBadge({ lock }: { lock: LockReason }) {
  const { t } = useI18n();
  return (
    <Badge tone="warn" title={t.lock[lock]}>
      <Lock className="size-3" />
      {lockLabel[lock]}
    </Badge>
  );
}

export function DiskIcon({ disk }: { disk: Disk }) {
  const Icon = disk.kind === "usb" ? Usb : disk.kind === "hdd" ? HardDrive : MemoryStick;
  return <Icon className="size-5 shrink-0 text-soft" aria-hidden="true" />;
}

/** Auswählbares Laufwerk für Backup und Restore. */
export function DiskOption({
  disk,
  selected,
  blockedReason,
  disabled,
  note,
  onSelect,
}: {
  disk: Disk;
  selected: boolean;
  blockedReason?: string;
  disabled?: boolean;
  /** Zusatz, etwa die Partition, auf die geschrieben wird. */
  note?: string;
  onSelect: () => void;
}) {
  const { t, format } = useI18n();
  const blocked = blockedReason !== undefined;
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled || blocked}
      onClick={onSelect}
      className={`w-full rounded-lg border p-4 text-left transition-colors duration-150 ${
        selected ? "border-ink bg-raised" : "border-line bg-panel enabled:hover:border-line-strong"
      }`}
    >
      <span className="mb-3 flex items-center gap-3">
        <DiskIcon disk={disk} />
        <span className="min-w-0 flex-1">
          <span className={`block truncate font-medium ${blocked ? "text-faint" : ""}`}>{disk.model || t.unknownDrive}</span>
          <span className="block truncate text-[13px] text-faint">
            {t.kind[disk.kind]} <span className="data ml-1 text-xs">{disk.path}</span>
            {note && <span className="ml-2 text-soft">{note}</span>}
            {disk.usbMbps !== undefined && disk.usbMbps <= 480 && <span className="ml-2 text-warn">{t.slowUsb}</span>}
          </span>
        </span>
        {blocked ? (
          <span className="flex shrink-0 items-center gap-1.5 text-[13px] text-warn">
            {disk.lock && <Lock className="size-3.5" />}
            {blockedReason}
          </span>
        ) : (
          <span className="data shrink-0 font-medium">{format.bytes(disk.sizeBytes)}</span>
        )}
        <span
          className={`grid size-5 shrink-0 place-items-center rounded-full border ${
            selected ? "border-ink bg-ink text-canvas" : blocked ? "border-line" : "border-line-strong"
          }`}
        >
          {selected && <Check className="size-3" strokeWidth={3} />}
        </span>
      </span>
      <span className={`block ${blocked ? "opacity-35" : ""}`}>
        <PartitionBar disk={disk} />
      </span>
    </button>
  );
}
