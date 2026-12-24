use tauri::Manager;

mod commands;
mod engine;
mod models;
mod scanner;
mod watch;

fn main() {
    // WebKitGTK zeigt unter WSLg mit dem DMABUF-Renderer oft ein leeres Fenster.
    // Muss vor dem Start weiterer Threads gesetzt werden.
    if scanner::is_wsl() && std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }

    tauri::Builder::default()
        .manage(engine::Engine::default())
        .invoke_handler(tauri::generate_handler![
            commands::get_disks,
            commands::power_off,
            commands::list_images,
            commands::start_job,
            commands::cancel_job
        ])
        .setup(|app| {
            // Auf dem Live-Stick füllt DiskReap den Bildschirm. Ein „×“ in der Titelleiste
            // würde den Rechner auch mitten in einem Vorgang ausschalten.
            if scanner::is_live() {
                engine::mount::clean_up();
                if let Some(window) = app.get_webview_window("main") {
                    window.set_decorations(false)?;
                }
            }
            watch::start(app.handle().clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("DiskReap konnte nicht gestartet werden");
}
