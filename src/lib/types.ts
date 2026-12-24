// Gegenstück zu src-tauri/src/models.rs.

import type { JobKind } from "./simulation";
import type { Text } from "./i18n";

export type DiskKind = "nvme" | "ssd" | "hdd" | "usb";
export type LockReason = "boot_medium" | "boot_medium_unknown" | "read_only";

export interface Partition {
  path: string;
  label: string | null;
  filesystem: string | null;
  uuid: string | null;
  isEfi: boolean;
  sizeBytes: number;
  usedBytes: number | null;
  mountPoints: string[];
}

export interface Disk {
  path: string;
  /** Leer, wenn das Laufwerk keinen Namen meldet. */
  model: string;
  serial: string | null;
  kind: DiskKind;
  sizeBytes: number;
  unallocatedBytes: number;
  temperatureCelsius: number | null;
  /** Nur bei USB: ausgehandeltes Tempo in Mbit/s. */
  usbMbps?: number;
  health: "good" | "unknown";
  lock: LockReason | null;
  inUse: boolean;
  partitions: Partition[];
}

export interface DiskReport {
  source: "system" | "mock";
  mockReason: string | null;
  /** "demo" gibt es nur in der Browser-Demo (site/demo). */
  mockCode: "forced" | "no_partitions" | "scan_failed" | "demo" | null;
  liveSystem: boolean;
  disks: Disk[];
}

/** Gegenstück zu engine::Event. */
export interface EngineStep {
  kind: "save" | "check" | "table" | "write";
  name: string;
  bytes: number;
}

export interface EngineError {
  code:
    | "cancelled"
    | "not_live"
    | "disk_changed"
    | "device_lost"
    | "locked"
    | "in_use"
    | "same_disk"
    | "too_small"
    | "sector_size"
    | "unsupported_target"
    | "hibernated"
    | "mount_failed"
    | "target_full"
    | "wrong_passphrase"
    | "image_corrupt"
    | "image_unsupported"
    | "tool_failed"
    | "io";
  detail: string;
}

export type EngineEvent =
  | { type: "plan"; steps: EngineStep[] }
  | { type: "progress"; step: number; done: number; total: number }
  | { type: "finished" }
  | { type: "failed"; error: EngineError };

export interface PartitionRef {
  path: string;
  uuid: string | null;
}

export interface ImageRef {
  partition: PartitionRef;
  folder: string;
}

/** Backup, das die Engine auf einem Laufwerk gefunden hat. */
export interface ImageInfo extends ImageRef {
  diskPath: string;
  createdAtUnix: number;
  sourceModel: string;
  sourceBytes: number;
  dataBytes: number;
  storedBytes: number;
  partitions: string[];
  encrypted: boolean;
}

type DiskRef = Pick<Disk, "path" | "model" | "serial" | "sizeBytes">;

/** Gegenstück zu engine::Request. */
export type EngineRequest =
  | { kind: "backup"; source: DiskRef; target: PartitionRef; level: number; verify: boolean; passphrase: string | null }
  | { kind: "verify"; image: ImageRef }
  | { kind: "restore"; image: ImageRef; target: DiskRef; passphrase: string | null };

export type ViewId = "dashboard" | "backup" | "restore" | "logs";

export type LogSource = "scanner" | JobKind;
export type LogLevel = "info" | "ok" | "warn" | "error";

export interface LogEntry {
  id: number;
  time: Date;
  level: LogLevel;
  source: LogSource;
  message: Text;
}
