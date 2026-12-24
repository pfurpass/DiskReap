//! Datentypen, die das Backend an das Frontend liefert.
//! Das Gegenstück in TypeScript liegt in `src/lib/types.ts`.

use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum DataSource {
    System,
    Mock,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum MockCode {
    Forced,
    NoPartitions,
    ScanFailed,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskReport {
    pub source: DataSource,
    /// Grund für die Beispieldaten, nur bei `DataSource::Mock`.
    pub mock_reason: Option<String>,
    /// Derselbe Grund als Code, den das Frontend übersetzt.
    pub mock_code: Option<MockCode>,
    /// Läuft DiskReap vom Live-Stick?
    pub live_system: bool,
    pub disks: Vec<Disk>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum DiskKind {
    Nvme,
    Ssd,
    Hdd,
    Usb,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Health {
    Good,
    /// Noch keine SMART-Abfrage vorhanden.
    Unknown,
}

/// Warum auf ein Laufwerk nicht geschrieben werden darf.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum LockReason {
    BootMedium,
    /// Live-System, aber der Stick wurde nicht gefunden: alles sperren.
    BootMediumUnknown,
    ReadOnly,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Disk {
    pub path: String,
    /// Leer, wenn das Laufwerk keinen Namen meldet.
    pub model: String,
    pub serial: Option<String>,
    pub kind: DiskKind,
    pub size_bytes: u64,
    /// Nicht partitionierter Platz.
    pub unallocated_bytes: u64,
    pub temperature_celsius: Option<i32>,
    /// Tempo der USB-Verbindung in Mbit/s, bei USB 2 höchstens 480.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub usb_mbps: Option<u32>,
    pub health: Health,
    pub lock: Option<LockReason>,
    /// Mindestens ein Dateisystem ist eingehängt oder als Swap aktiv.
    pub in_use: bool,
    pub partitions: Vec<Partition>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Partition {
    pub path: String,
    pub label: Option<String>,
    pub filesystem: Option<String>,
    pub uuid: Option<String>,
    pub is_efi: bool,
    pub size_bytes: u64,
    /// Nur bekannt, wenn das Dateisystem eingehängt ist.
    pub used_bytes: Option<u64>,
    pub mount_points: Vec<String>,
}
