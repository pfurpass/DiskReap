import type { Text } from "./i18n";
import type { ImageInfo } from "./types";

// Beispiel-Images für die Simulation. Auf dem Live-Stick kommen echte von der Engine.

export interface BackupImage {
  id: string;
  name: Text;
  /** ISO 8601, Ortszeit. */
  created: string;
  sourceModel: string;
  sourceBytes: number;
  dataBytes: number;
  storedBytes: number;
  partitions: string[];
  encrypted: boolean;
  /** Nur bei echten Images. */
  info?: ImageInfo;
}

export function toBackupImage(info: ImageInfo): BackupImage {
  return {
    id: `${info.partition.path}/${info.folder}`,
    name: (t) => info.sourceModel || t.unknownDrive,
    created: new Date(info.createdAtUnix * 1000).toISOString(),
    sourceModel: info.sourceModel,
    sourceBytes: info.sourceBytes,
    dataBytes: info.dataBytes,
    storedBytes: info.storedBytes,
    partitions: info.partitions,
    encrypted: info.encrypted,
    info,
  };
}

export const sampleImages: BackupImage[] = [
  {
    id: "workstation-2026-12-20",
    name: (t) => t.restore.sampleNames.workstation,
    created: "2026-12-20T22:14",
    sourceModel: "Samsung SSD 990 PRO 1TB",
    sourceBytes: 1_000_204_886_016,
    dataBytes: 426e9,
    storedBytes: 231e9,
    partitions: ["EFI", "Root", "Home", "Windows"],
    encrypted: true,
  },
  {
    id: "workstation-2026-12-06",
    name: (t) => t.restore.sampleNames.kernel,
    created: "2026-12-06T09:41",
    sourceModel: "Samsung SSD 990 PRO 1TB",
    sourceBytes: 1_000_204_886_016,
    dataBytes: 398e9,
    storedBytes: 214e9,
    partitions: ["EFI", "Root", "Home", "Windows"],
    encrypted: false,
  },
  {
    id: "laptop-2026-11-28",
    name: (t) => t.restore.sampleNames.laptop,
    created: "2026-11-28T18:03",
    sourceModel: "WD Black SN770 500GB",
    sourceBytes: 500_107_862_016,
    dataBytes: 126e9,
    storedBytes: 71e9,
    partitions: ["EFI", "Root"],
    encrypted: false,
  },
];
