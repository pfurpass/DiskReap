//! Schutz vor dem Überschreiben des falschen Laufwerks.

use std::path::PathBuf;

use super::{BootMediumStatus, Disk};

#[derive(Debug, PartialEq, Eq, thiserror::Error)]
pub enum GuardError {
    #[error("{0} ist das Boot-Medium und gesperrt")]
    BootMedium(PathBuf),
    #[error("{0} ist gesperrt: Boot-Medium-Status unbekannt")]
    BootStatusUnknown(PathBuf),
    #[error("{0} ist schreibgeschützt")]
    ReadOnly(PathBuf),
    #[error("{0} ist noch eingehängt")]
    Mounted(PathBuf),
}

/// Ein Laufwerk, das alle Schreibschutz-Prüfungen bestanden hat.
///
/// Das Feld ist privat: Der einzige Weg zu diesem Typ führt über `TryFrom`.
/// Ein `RestoreJob` kann so kein ungeprüftes Ziel enthalten.
/// Die Prüfung ist eine Momentaufnahme, daher muss die Engine sie direkt
/// vor dem ersten Schreibzugriff mit frischen Scan-Daten wiederholen.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WritableTarget(Disk);

impl WritableTarget {
    pub fn disk(&self) -> &Disk {
        &self.0
    }
}

impl TryFrom<Disk> for WritableTarget {
    type Error = GuardError;

    fn try_from(disk: Disk) -> Result<Self, Self::Error> {
        match disk.boot_medium {
            BootMediumStatus::BootMedium => return Err(GuardError::BootMedium(disk.path)),
            BootMediumStatus::Unknown => return Err(GuardError::BootStatusUnknown(disk.path)),
            BootMediumStatus::NotBootMedium => {}
        }
        if disk.read_only {
            return Err(GuardError::ReadOnly(disk.path));
        }
        if !disk.mount_points.is_empty() {
            return Err(GuardError::Mounted(disk.path));
        }
        if let Some(part) = disk.partitions.iter().find(|p| !p.mount_points.is_empty()) {
            return Err(GuardError::Mounted(part.path.clone()));
        }
        Ok(Self(disk))
    }
}
