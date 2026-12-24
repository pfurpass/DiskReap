use std::sync::mpsc;

use anyhow::Context;
use diskreap::{
    config::{Config, LogBuffer, LogLevel},
    scanner::{DiskScanner, StubScanner},
    ui::{self, App},
};

fn main() -> anyhow::Result<()> {
    let config = Config::load().context("Konfiguration konnte nicht geladen werden")?;
    let logs = LogBuffer::new(config.log_level);
    logs.push(LogLevel::Info, "DiskReap gestartet (Skelett)");

    let disks = match StubScanner.scan() {
        Ok(disks) => disks,
        Err(err) => {
            logs.push(LogLevel::Warn, format!("Laufwerks-Scan: {err}"));
            Vec::new()
        }
    };

    // Der Sender geht später an den Worker-Thread, in dem die Engine läuft.
    let (_progress_tx, progress_rx) = mpsc::channel();

    ui::run(App::new(config, logs, disks, progress_rx)).context("TUI-Fehler")
}
