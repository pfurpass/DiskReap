//! Bemerkt, wenn Laufwerke angeschlossen oder abgezogen werden.

use std::{collections::BTreeMap, fs, thread, time::Duration};

use tauri::{AppHandle, Emitter};

const INTERVAL: Duration = Duration::from_secs(1);
/// Das Frontend liest die Laufwerke daraufhin neu ein.
pub const EVENT: &str = "disks-changed";

/// Alle Laufwerke und Partitionen mit ihrer Größe. Kartenleser gibt es auch ohne
/// Karte, dann mit der Größe 0.
fn snapshot() -> BTreeMap<String, String> {
    fs::read_dir("/sys/class/block")
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().into_string().ok()?;
            let size = fs::read_to_string(entry.path().join("size")).ok()?;
            Some((name, size))
        })
        .collect()
}

pub fn start(app: AppHandle) {
    thread::spawn(move || {
        let mut known = snapshot();
        loop {
            thread::sleep(INTERVAL);
            let now = snapshot();
            if now == known {
                continue;
            }
            known = now;
            // Erst danach kennt lsblk Namen, Dateisysteme und UUIDs.
            crate::engine::settle();
            if let Err(err) = app.emit(EVENT, ()) {
                eprintln!("Änderung der Laufwerke nicht gemeldet: {err}");
            }
        }
    });
}
