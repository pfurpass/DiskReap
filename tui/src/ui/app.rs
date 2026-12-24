//! Zustand der Oberfläche, unabhängig vom Terminal testbar.

use std::sync::mpsc::Receiver;

use ratatui::crossterm::event::{KeyCode, KeyEvent, KeyEventKind, KeyModifiers};

use crate::{
    config::{Config, LogBuffer, LogLevel},
    engine::ProgressEvent,
    scanner::Disk,
};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum View {
    #[default]
    Dashboard,
    Backup,
    Restore,
    Logs,
}

impl View {
    pub const ALL: [Self; 4] = [Self::Dashboard, Self::Backup, Self::Restore, Self::Logs];

    pub fn title(self) -> &'static str {
        match self {
            Self::Dashboard => "Dashboard",
            Self::Backup => "Backup",
            Self::Restore => "Restore",
            Self::Logs => "Logs",
        }
    }

    /// Position in [`View::ALL`].
    pub fn index(self) -> usize {
        self as usize
    }

    fn next(self) -> Self {
        Self::ALL[(self.index() + 1) % Self::ALL.len()]
    }

    fn previous(self) -> Self {
        Self::ALL[(self.index() + Self::ALL.len() - 1) % Self::ALL.len()]
    }
}

pub struct App {
    pub(super) config: Config,
    pub(super) logs: LogBuffer,
    pub(super) disks: Vec<Disk>,
    pub(super) status: String,
    progress: Receiver<ProgressEvent>,
    view: View,
    should_quit: bool,
}

impl App {
    pub fn new(
        config: Config,
        logs: LogBuffer,
        disks: Vec<Disk>,
        progress: Receiver<ProgressEvent>,
    ) -> Self {
        Self {
            config,
            logs,
            disks,
            status: "Bereit".into(),
            progress,
            view: View::default(),
            should_quit: false,
        }
    }

    pub fn view(&self) -> View {
        self.view
    }

    pub fn status(&self) -> &str {
        &self.status
    }

    pub fn should_quit(&self) -> bool {
        self.should_quit
    }

    pub fn handle_key(&mut self, key: KeyEvent) {
        if key.kind != KeyEventKind::Press {
            return;
        }
        match key.code {
            KeyCode::Char('c') if key.modifiers.contains(KeyModifiers::CONTROL) => {
                self.should_quit = true;
            }
            KeyCode::Char('q') => self.should_quit = true,
            KeyCode::Tab | KeyCode::Right => self.view = self.view.next(),
            KeyCode::BackTab | KeyCode::Left => self.view = self.view.previous(),
            KeyCode::Char('1') => self.view = View::Dashboard,
            KeyCode::Char('2') => self.view = View::Backup,
            KeyCode::Char('3') => self.view = View::Restore,
            KeyCode::Char('4') => self.view = View::Logs,
            _ => {}
        }
    }

    /// Verarbeitet alle anstehenden Engine-Meldungen, ohne zu blockieren.
    pub fn drain_progress(&mut self) {
        while let Ok(event) = self.progress.try_recv() {
            self.apply_progress(event);
        }
    }

    fn apply_progress(&mut self, event: ProgressEvent) {
        match event {
            ProgressEvent::Started { operation, .. } => {
                self.status = format!("{operation} läuft");
                self.logs.push(LogLevel::Info, self.status.as_str());
            }
            ProgressEvent::Advanced {
                done_bytes,
                total_bytes,
            } => {
                let percent = if total_bytes == 0 {
                    0
                } else {
                    // u128, damit die Multiplikation nicht überläuft.
                    u128::from(done_bytes) * 100 / u128::from(total_bytes)
                };
                self.status = format!("Fortschritt: {} %", percent.min(100));
            }
            ProgressEvent::Message(message) => self.logs.push(LogLevel::Info, message),
            ProgressEvent::Finished(operation) => {
                self.status = format!("{operation} abgeschlossen");
                self.logs.push(LogLevel::Info, self.status.as_str());
            }
            ProgressEvent::Failed { operation, error } => {
                self.status = format!("{operation} fehlgeschlagen: {error}");
                self.logs.push(LogLevel::Error, self.status.as_str());
            }
        }
    }
}
