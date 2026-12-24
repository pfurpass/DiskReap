//! Fehler der Engine. Das Frontend übersetzt den Code, `detail` bleibt wie er ist.

use std::io;

use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ErrorCode {
    /// Kein Fehler: Der Vorgang wurde abgebrochen.
    Cancelled,
    /// Echte Vorgänge gibt es nur auf dem Live-Stick.
    NotLive,
    /// Das gewählte Laufwerk ist weg oder ein anderes als bei der Auswahl.
    DiskChanged,
    /// Ein beteiligtes Laufwerk ist während des Vorgangs verschwunden.
    DeviceLost,
    Locked,
    InUse,
    SameDisk,
    TooSmall,
    SectorSize,
    UnsupportedTarget,
    Hibernated,
    MountFailed,
    TargetFull,
    WrongPassphrase,
    ImageCorrupt,
    ImageUnsupported,
    ToolFailed,
    Io,
}

#[derive(Debug, Clone, Serialize)]
pub struct Error {
    pub code: ErrorCode,
    pub detail: String,
}

pub type Result<T> = std::result::Result<T, Error>;

impl Error {
    pub fn new(code: ErrorCode, detail: impl Into<String>) -> Self {
        Self {
            code,
            detail: detail.into(),
        }
    }
}

impl From<ErrorCode> for Error {
    fn from(code: ErrorCode) -> Self {
        Self::new(code, "")
    }
}

impl From<io::Error> for Error {
    fn from(err: io::Error) -> Self {
        let code = match err.kind() {
            io::ErrorKind::StorageFull | io::ErrorKind::QuotaExceeded => ErrorCode::TargetFull,
            _ => ErrorCode::Io,
        };
        Self::new(code, err.to_string())
    }
}
