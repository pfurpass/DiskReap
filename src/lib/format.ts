import type { Disk, Partition } from "./types";

const locales = { de: "de-DE", en: "en-GB" } as const;

export function createFormat(lang: keyof typeof locales) {
  const locale = locales[lang];
  const decimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  return {
    /** Dezimale Einheiten, wie sie auch auf Laufwerken aufgedruckt sind. */
    bytes(bytes: number): string {
      const units = ["B", "KB", "MB", "GB", "TB", "PB"];
      let value = bytes;
      let unit = 0;
      while (value >= 1000 && unit < units.length - 1) {
        value /= 1000;
        unit++;
      }
      return `${decimal.format(value >= 100 ? Math.round(value) : value)} ${units[unit]}`;
    },
    integer: (value: number) => Math.round(value).toLocaleString(locale),
    time: (date: Date) => date.toLocaleTimeString(locale),
    dateTime: (iso: string) => dateTime.format(new Date(iso)),
  };
}

/** Minuten und Sekunden, z. B. `5:07`. */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function partitionName(p: Partition): string {
  return p.label ?? (p.isEfi ? "EFI" : p.path.replace("/dev/", ""));
}

export function partitionColor(p: Partition): string {
  if (p.isEfi) return "var(--color-fs-efi)";
  if (p.mountPoints.includes("/home") || p.label?.toLowerCase() === "home") {
    return "var(--color-fs-home)";
  }
  if (p.filesystem === "ntfs") return "var(--color-fs-ntfs)";
  if (p.filesystem?.startsWith("ext")) return "var(--color-fs-ext4)";
  return "var(--color-fs-other)";
}

/** Zu sichernde Datenmenge: belegter Platz, sonst die volle Partitionsgröße. */
export function payloadBytes(disk: Disk): number {
  if (disk.partitions.length === 0) return disk.sizeBytes;
  return disk.partitions.reduce((sum, p) => sum + (p.usedBytes ?? p.sizeBytes), 0);
}
