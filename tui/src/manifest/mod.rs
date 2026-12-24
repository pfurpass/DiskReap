//! Struktur der `manifest.json` und Checksummen.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::scanner::{Disk, Partition};

/// Bei jeder inkompatiblen Änderung am Manifest erhöhen.
pub const MANIFEST_FORMAT_VERSION: u32 = 1;

#[derive(Debug, thiserror::Error)]
pub enum ManifestError {
    #[error("{0} ist noch nicht implementiert")]
    NotImplemented(&'static str),
    #[error("Manifest-Version {found} wird nicht unterstützt (erwartet: {expected})")]
    UnsupportedVersion { found: u32, expected: u32 },
    #[error("ungültiges Manifest: {0}")]
    Json(#[from] serde_json::Error),
    #[error("E/A-Fehler: {0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ChecksumAlgorithm {
    Sha256,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Checksum {
    pub algorithm: ChecksumAlgorithm,
    /// Hexadezimal in Kleinbuchstaben.
    pub value: String,
}

/// Abbild einer einzelnen Partition.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PartitionImage {
    pub partition: Partition,
    /// Pfad relativ zum Backup-Verzeichnis.
    pub file: PathBuf,
    pub stored_bytes: u64,
    pub checksum: Checksum,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Manifest {
    pub format_version: u32,
    pub tool_version: String,
    /// Sekunden seit der Unix-Epoche (UTC).
    pub created_at_unix: u64,
    pub source: Disk,
    pub images: Vec<PartitionImage>,
}

impl Manifest {
    pub fn to_json(&self) -> Result<String, ManifestError> {
        Ok(serde_json::to_string_pretty(self)?)
    }

    pub fn from_json(json: &str) -> Result<Self, ManifestError> {
        // Zuerst nur die Version lesen: Neuere Formate sollen als solche
        // gemeldet werden und nicht als unverständlicher Feldfehler.
        #[derive(Deserialize)]
        struct Header {
            format_version: u32,
        }
        let found = serde_json::from_str::<Header>(json)?.format_version;
        if found != MANIFEST_FORMAT_VERSION {
            return Err(ManifestError::UnsupportedVersion {
                found,
                expected: MANIFEST_FORMAT_VERSION,
            });
        }
        Ok(serde_json::from_str(json)?)
    }
}

/// Lädt und speichert Manifeste in einem Backup-Verzeichnis.
pub trait ManifestStore {
    fn load(&self, backup_dir: &Path) -> Result<Manifest, ManifestError>;
    fn save(&self, backup_dir: &Path, manifest: &Manifest) -> Result<(), ManifestError>;
}

pub trait Checksummer {
    fn checksum_file(&self, path: &Path) -> Result<Checksum, ManifestError>;
}

#[derive(Debug, Default, Clone, Copy)]
pub struct StubManifestStore;

impl ManifestStore for StubManifestStore {
    fn load(&self, _backup_dir: &Path) -> Result<Manifest, ManifestError> {
        Err(ManifestError::NotImplemented("Laden von Manifesten"))
    }

    fn save(&self, _backup_dir: &Path, _manifest: &Manifest) -> Result<(), ManifestError> {
        Err(ManifestError::NotImplemented("Speichern von Manifesten"))
    }
}

#[derive(Debug, Default, Clone, Copy)]
pub struct StubChecksummer;

impl Checksummer for StubChecksummer {
    fn checksum_file(&self, _path: &Path) -> Result<Checksum, ManifestError> {
        Err(ManifestError::NotImplemented("Checksummen-Berechnung"))
    }
}
