//! Schnittstelle zwischen Frontend und Backend.

use tauri::{ipc::Channel, AppHandle, Manager, State};

use crate::{
    engine::{self, Engine, Event, ImageInfo, Request},
    models::DiskReport,
    scanner,
};

/// Liefert die Laufwerke des Systems oder, falls keine brauchbaren gefunden
/// werden, Beispieldaten. `source` sagt dem Frontend, was davon es ist.
///
/// `async` lässt Tauri den Aufruf von `lsblk` außerhalb des UI-Threads laufen.
#[tauri::command(async)]
pub fn get_disks() -> DiskReport {
    scanner::report()
}

/// Beendet DiskReap auf dem Live-Stick. Den Rechner schaltet danach systemd aus
/// (`SuccessAction=poweroff` in `diskreap.service`). Auf einem installierten
/// System tut der Befehl nichts.
#[tauri::command]
pub fn power_off(app: AppHandle, engine: State<Engine>) {
    if scanner::is_live() && !engine.is_running() {
        app.exit(0);
    }
}

/// Sucht auf den angeschlossenen Laufwerken nach Backups. Nur auf dem Live-Stick.
#[tauri::command(async)]
pub fn list_images(engine: State<Engine>) -> engine::Result<Vec<ImageInfo>> {
    engine.list_images()
}

/// Startet Backup, Prüfung oder Restore. Kehrt sofort zurück, der Verlauf kommt
/// über `on_event`. Außerhalb des Live-Sticks lehnt die Engine alles ab.
#[tauri::command]
pub fn start_job(app: AppHandle, request: Request, on_event: Channel<Event>) {
    std::thread::spawn(move || {
        app.state::<Engine>().run(request, &|event| {
            if let Err(err) = on_event.send(event) {
                eprintln!("Fortschritt nicht gemeldet: {err}");
            }
        });
    });
}

#[tauri::command]
pub fn cancel_job(engine: State<Engine>) {
    engine.cancel();
}
