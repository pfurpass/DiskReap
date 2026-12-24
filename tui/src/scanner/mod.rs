//! Laufwerks- und Partitionserkennung sowie Sperre des Boot-Mediums.

mod guard;

use std::path::PathBuf;

use serde::{Deserialize, Serialize};

pub use guard::{GuardError, WritableTarget};

#[derive(Debug, thiserror::Error)]
pub enum ScanError {
    #[error("Laufwerkserkennung ist noch nicht implementiert")]
    NotImplemented,
    #[error("E/A-Fehler beim Scannen: {0}")]
    Io(#[from] std::io::Error),
}

/// Gehört das Laufwerk zum laufenden DiskReap-Live-System?
///
/// `Unknown` ist der Standard und gilt für Schreibzugriffe als gesperrt.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BootMediumStatus {
    #[default]
    Unknown,
    BootMedium,
    NotBootMedium,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PartitionTable {
    Gpt,
    Mbr,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Partition {
    /// Gerätepfad, z. B. `/dev/nvme0n1p2`.
    pub path: PathBuf,
    pub number: u32,
    pub start_bytes: u64,
    pub size_bytes: u64,
    pub filesystem: Option<String>,
    pub label: Option<String>,
    pub uuid: Option<String>,
    pub mount_points: Vec<PathBuf>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Disk {
    /// Gerätepfad, z. B. `/dev/sda`. Kann sich zwischen Boots ändern.
    pub path: PathBuf,
    /// Stabile Kennung (WWN oder Seriennummer), sofern vorhanden.
    pub stable_id: Option<String>,
    pub model: Option<String>,
    pub size_bytes: u64,
    pub sector_size: u32,
    pub removable: bool,
    pub read_only: bool,
    pub boot_medium: BootMediumStatus,
    pub partition_table: Option<PartitionTable>,
    pub partitions: Vec<Partition>,
    /// Einhängepunkte des Laufwerks selbst (Dateisystem ohne Partitionstabelle).
    pub mount_points: Vec<PathBuf>,
}

pub trait DiskScanner {
    /// Liefert alle erkannten Laufwerke inklusive Boot-Medium-Status.
    fn scan(&self) -> Result<Vec<Disk>, ScanError>;
}

/// Platzhalter, der bewusst keine erfundenen Laufwerke liefert.
// TODO: Durch einen Scanner auf Basis von `lsblk --json` oder sysfs ersetzen.
// Achtung: Mit `copytoram` ist der Stick nach dem Booten nicht mehr gemountet.
// Das Boot-Medium muss daher über `archisosearchuuid` aus /proc/cmdline
// erkannt werden, nicht über die Mount-Tabelle.
#[derive(Debug, Default, Clone, Copy)]
pub struct StubScanner;

impl DiskScanner for StubScanner {
    fn scan(&self) -> Result<Vec<Disk>, ScanError> {
        Err(ScanError::NotImplemented)
    }
}
