//! Fullscreen-TUI mit Navigation und Statuszeile.

mod app;
mod views;

use std::io;

use ratatui::{
    DefaultTerminal,
    crossterm::event::{self, Event},
};

pub use app::{App, View};
pub use views::draw;

use crate::config::UI_TICK;

/// Startet die TUI und blockiert, bis sie beendet wird.
///
/// Das Terminal wird auch bei Fehlern wiederhergestellt; für Panics
/// installiert `ratatui::try_init` einen entsprechenden Hook.
pub fn run(mut app: App) -> io::Result<()> {
    let mut terminal = ratatui::try_init()?;
    let result = event_loop(&mut terminal, &mut app);
    let restored = ratatui::try_restore();
    result.and(restored)
}

fn event_loop(terminal: &mut DefaultTerminal, app: &mut App) -> io::Result<()> {
    while !app.should_quit() {
        app.drain_progress();
        terminal.draw(|frame| draw(frame, app))?;
        if event::poll(UI_TICK)?
            && let Event::Key(key) = event::read()?
        {
            app.handle_key(key);
        }
    }
    Ok(())
}
