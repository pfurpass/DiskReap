//! `manifest.json`: beschreibt ein Backup. Es wird als Letztes geschrieben, ein
//! Ordner ohne Manifest ist also ein unvollständiges Backup.

use std::{
    fs::{self, File},
    io::Write,
    path::Path,
};

use serde::{Deserialize, Serialize};

use super::error::{Error, ErrorCode, Result};

/// Bei jeder inkompatiblen Änderung am Manifest erhöhen.
pub const MANIFEST_FORMAT_VERSION: u32 = 1;
pub const FILE_NAME: &str = "manifest.json";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Manifest {
    pub format_version: u32,
    pub tool_version: String,
    /// Sekunden seit der Unix-Epoche (UTC).
    pub created_at_unix: u64,
    /// Alle Dateien außer dem Manifest sind mit age und einer Passphrase verschlüsselt.
    pub encrypted: bool,
    pub source: SourceDisk,
    /// Ausgabe von `sfdisk --dump`. Fehlt, wenn das Laufwerk keine Partitionen hat.
    pub partition_table: Option<StoredFile>,
    /// Anfang des Laufwerks mit dem BIOS-Bootloader.
    pub boot_area: Option<StoredFile>,
    pub images: Vec<PartitionImage>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SourceDisk {
    pub model: String,
    pub serial: Option<String>,
    pub size_bytes: u64,
    pub sector_size: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct StoredFile {
    /// Dateiname im Backup-Ordner.
    pub file: String,
    pub stored_bytes: u64,
    /// Über die Datei, wie sie auf dem Datenträger liegt.
    pub sha256: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Content {
    /// Image von partclone, nur die belegten Blöcke.
    Partclone,
    /// Die Bytes der Partition vom Anfang an.
    Raw,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PartitionImage {
    /// Nummer in der Partitionstabelle. 0 steht für das ganze Laufwerk.
    pub number: u32,
    pub label: Option<String>,
    pub filesystem: Option<String>,
    pub size_bytes: u64,
    pub content: Content,
    /// Datenmenge vor der Kompression.
    pub data_bytes: u64,
    #[serde(flatten)]
    pub stored: StoredFile,
}

impl Manifest {
    pub fn files(&self) -> impl Iterator<Item = &StoredFile> {
        self.partition_table
            .iter()
            .chain(&self.boot_area)
            .chain(self.images.iter().map(|i| &i.stored))
    }

    pub fn stored_bytes(&self) -> u64 {
        self.files().map(|f| f.stored_bytes).sum()
    }

    pub fn load(dir: &Path) -> Result<Self> {
        Self::from_json(&fs::read_to_string(dir.join(FILE_NAME))?)
    }

    pub fn from_json(json: &str) -> Result<Self> {
        // Zuerst nur die Version lesen: Neuere Formate sollen als solche
        // gemeldet werden und nicht als unverständlicher Feldfehler.
        #[derive(Deserialize)]
        struct Header {
            format_version: u32,
        }
        let corrupt = |e: serde_json::Error| Error::new(ErrorCode::ImageCorrupt, e.to_string());
        let found = serde_json::from_str::<Header>(json)
            .map_err(corrupt)?
            .format_version;
        if found != MANIFEST_FORMAT_VERSION {
            return Err(Error::new(
                ErrorCode::ImageUnsupported,
                format!("Version {found}"),
            ));
        }
        let manifest: Self = serde_json::from_str(json).map_err(corrupt)?;
        manifest.validate()?;
        Ok(manifest)
    }

    /// Das Manifest kommt von einem Datenträger und ist nicht vertrauenswürdig.
    fn validate(&self) -> Result<()> {
        let safe_name = |name: &str| {
            !name.is_empty()
                && !name.starts_with('.')
                && name
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
        };
        let mut numbers: Vec<u32> = self.images.iter().map(|i| i.number).collect();
        numbers.sort_unstable();
        let unique = numbers.windows(2).all(|w| w[0] != w[1]);
        // Entweder ein ganzes Laufwerk (0) oder eine Tabelle mit Partitionen ab 1.
        let layout_ok = match &self.partition_table {
            Some(_) => numbers.first() != Some(&0),
            None => numbers == [0] && self.boot_area.is_none(),
        };
        if unique && layout_ok && self.files().all(|f| safe_name(&f.file)) {
            Ok(())
        } else {
            Err(Error::new(ErrorCode::ImageCorrupt, FILE_NAME))
        }
    }

    pub fn save(&self, dir: &Path) -> Result<()> {
        let json = serde_json::to_vec_pretty(self)
            .map_err(|e| Error::new(ErrorCode::Io, e.to_string()))?;
        let partial = dir.join("manifest.json.part");
        let mut file = File::create_new(&partial)?;
        file.write_all(&json)?;
        file.sync_all()?;
        fs::rename(&partial, dir.join(FILE_NAME))?;
        File::open(dir)?.sync_all().or_else(|err| {
            // Nicht jedes Dateisystem kann Ordner einzeln schreiben. Das Aushängen
            // danach schreibt ohnehin alles.
            eprintln!("Ordner nicht synchronisiert: {err}");
            Ok(())
        })
    }
}
