use std::{
    fmt,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Operation {
    Backup,
    Verify,
    Restore,
}

impl fmt::Display for Operation {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.pad(match self {
            Self::Backup => "Backup",
            Self::Verify => "Verify",
            Self::Restore => "Restore",
        })
    }
}

/// Meldungen der Engine an die Oberfläche.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ProgressEvent {
    Started {
        operation: Operation,
        total_bytes: u64,
    },
    Advanced {
        done_bytes: u64,
        total_bytes: u64,
    },
    Message(String),
    Finished(Operation),
    Failed {
        operation: Operation,
        error: String,
    },
}

/// Abbruchsignal, das UI und Engine teilen.
#[derive(Debug, Clone, Default)]
pub struct CancelToken(Arc<AtomicBool>);

impl CancelToken {
    pub fn cancel(&self) {
        self.0.store(true, Ordering::Relaxed);
    }

    pub fn is_cancelled(&self) -> bool {
        self.0.load(Ordering::Relaxed)
    }
}
