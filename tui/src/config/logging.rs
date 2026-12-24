//! Log-Puffer im Speicher.
//!
//! Die TUI belegt das ganze Terminal, deshalb darf nichts nach stdout/stderr
//! geschrieben werden. Einträge landen hier und erscheinen in der Logs-Ansicht.

use std::{
    collections::VecDeque,
    fmt,
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    time::SystemTime,
};

use super::LOG_CAPACITY;

/// Aufsteigend nach Schweregrad sortiert.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum LogLevel {
    Debug,
    Info,
    Warn,
    Error,
}

impl fmt::Display for LogLevel {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.pad(match self {
            Self::Debug => "DEBUG",
            Self::Info => "INFO",
            Self::Warn => "WARN",
            Self::Error => "ERROR",
        })
    }
}

#[derive(Debug, Clone)]
pub struct LogEntry {
    pub time: SystemTime,
    pub level: LogLevel,
    pub message: String,
}

/// Threadsicherer Ringpuffer. Klone teilen sich denselben Inhalt.
#[derive(Debug, Clone)]
pub struct LogBuffer {
    min_level: LogLevel,
    entries: Arc<Mutex<VecDeque<LogEntry>>>,
}

impl LogBuffer {
    pub fn new(min_level: LogLevel) -> Self {
        Self {
            min_level,
            entries: Arc::default(),
        }
    }

    pub fn push(&self, level: LogLevel, message: impl Into<String>) {
        if level < self.min_level {
            return;
        }
        let mut entries = self.lock();
        if entries.len() == LOG_CAPACITY {
            entries.pop_front();
        }
        entries.push_back(LogEntry {
            time: SystemTime::now(),
            level,
            message: message.into(),
        });
    }

    /// Die neuesten `count` Einträge, ältester zuerst.
    pub fn tail(&self, count: usize) -> Vec<LogEntry> {
        let entries = self.lock();
        let skip = entries.len().saturating_sub(count);
        entries.iter().skip(skip).cloned().collect()
    }

    // Ein Panic in einem anderen Thread soll das Logging nicht mitreißen.
    fn lock(&self) -> MutexGuard<'_, VecDeque<LogEntry>> {
        self.entries.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn filters_below_min_level_and_drops_oldest() {
        let logs = LogBuffer::new(LogLevel::Info);
        logs.push(LogLevel::Debug, "unsichtbar");
        for i in 0..=LOG_CAPACITY {
            logs.push(LogLevel::Info, i.to_string());
        }
        let all = logs.tail(usize::MAX);
        assert_eq!(all.len(), LOG_CAPACITY);
        assert_eq!(all[0].message, "1");
    }
}
