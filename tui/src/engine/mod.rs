//! Orchestrierung von Backup, Verify und Restore.

mod progress;

use std::{path::PathBuf, sync::mpsc::Sender};

use crate::{
    manifest::{Manifest, ManifestError},
    scanner::{Disk, GuardError, WritableTarget},
};

pub use progress::{CancelToken, Operation, ProgressEvent};

#[derive(Debug, thiserror::Error)]
pub enum EngineError {
    #[error("{0} ist noch nicht implementiert")]
    NotImplemented(Operation),
    #[error("Vorgang abgebrochen")]
    Cancelled,
    #[error(transparent)]
    Guard(#[from] GuardError),
    #[error(transparent)]
    Manifest(#[from] ManifestError),
    #[error("E/A-Fehler: {0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BackupJob {
    pub source: Disk,
    /// Nummern der zu sichernden Partitionen.
    pub partitions: Vec<u32>,
    pub destination: PathBuf,
    pub verify_after: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VerifyJob {
    pub backup_dir: PathBuf,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RestoreJob {
    pub backup_dir: PathBuf,
    /// Kann nur ein geprüftes Laufwerk sein, siehe [`WritableTarget`].
    pub target: WritableTarget,
}

/// Führt Jobs blockierend aus. Aufrufer starten sie in einem Worker-Thread
/// und empfangen den Fortschritt über den Channel.
pub trait Engine: Send {
    fn backup(
        &self,
        job: &BackupJob,
        progress: &Sender<ProgressEvent>,
        cancel: &CancelToken,
    ) -> Result<Manifest, EngineError>;

    fn verify(
        &self,
        job: &VerifyJob,
        progress: &Sender<ProgressEvent>,
        cancel: &CancelToken,
    ) -> Result<(), EngineError>;

    fn restore(
        &self,
        job: &RestoreJob,
        progress: &Sender<ProgressEvent>,
        cancel: &CancelToken,
    ) -> Result<(), EngineError>;
}

/// Platzhalter: Jede Operation schlägt fehl, statt Erfolg vorzutäuschen.
#[derive(Debug, Default, Clone, Copy)]
pub struct StubEngine;

impl Engine for StubEngine {
    fn backup(
        &self,
        _job: &BackupJob,
        _progress: &Sender<ProgressEvent>,
        _cancel: &CancelToken,
    ) -> Result<Manifest, EngineError> {
        Err(EngineError::NotImplemented(Operation::Backup))
    }

    fn verify(
        &self,
        _job: &VerifyJob,
        _progress: &Sender<ProgressEvent>,
        _cancel: &CancelToken,
    ) -> Result<(), EngineError> {
        Err(EngineError::NotImplemented(Operation::Verify))
    }

    fn restore(
        &self,
        _job: &RestoreJob,
        _progress: &Sender<ProgressEvent>,
        _cancel: &CancelToken,
    ) -> Result<(), EngineError> {
        Err(EngineError::NotImplemented(Operation::Restore))
    }
}
