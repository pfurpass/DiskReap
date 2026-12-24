//! Konfiguration, Konstanten und Logging.

mod logging;

use std::{path::PathBuf, time::Duration};

pub use logging::{LogBuffer, LogEntry, LogLevel};

pub const APP_NAME: &str = "DiskReap";
pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
/// Dateiname des Manifests in jedem Backup-Verzeichnis.
pub const MANIFEST_FILE_NAME: &str = "manifest.json";
/// Wie lange die TUI pro Durchlauf auf Eingaben wartet.
pub const UI_TICK: Duration = Duration::from_millis(100);
/// Maximale Zahl der im Speicher gehaltenen Log-Einträge.
pub const LOG_CAPACITY: usize = 1_000;

#[derive(Debug, thiserror::Error)]
pub enum ConfigError {
    #[error("ungültige Konfiguration: {0}")]
    Invalid(String),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Config {
    /// Einhängepunkt, unter dem Backups abgelegt werden.
    pub backup_root: PathBuf,
    pub log_level: LogLevel,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            backup_root: PathBuf::from("/mnt/diskreap"),
            log_level: LogLevel::Info,
        }
    }
}

impl Config {
    /// Stub: liefert die Standardwerte.
    // TODO: Konfigurationsdatei und Kernel-Parameter auswerten.
    pub fn load() -> Result<Self, ConfigError> {
        Ok(Self::default())
    }
}
