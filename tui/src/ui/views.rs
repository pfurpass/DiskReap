//! Darstellung der einzelnen Ansichten.

use ratatui::{
    Frame,
    layout::{Constraint, Layout, Rect},
    style::{Color, Modifier, Style},
    text::Line,
    widgets::{Block, Paragraph, Tabs, Wrap},
};

use super::{App, View};
use crate::config::{APP_NAME, APP_VERSION, LogLevel};

const ACCENT: Color = Color::Cyan;

pub fn draw(frame: &mut Frame, app: &App) {
    let [header, body, status, help] = Layout::vertical([
        Constraint::Length(3),
        Constraint::Min(0),
        Constraint::Length(1),
        Constraint::Length(1),
    ])
    .areas(frame.area());

    draw_header(frame, header, app);
    match app.view() {
        View::Dashboard => draw_dashboard(frame, body, app),
        View::Backup => draw_backup(frame, body, app),
        View::Restore => draw_restore(frame, body),
        View::Logs => draw_logs(frame, body, app),
    }
    frame.render_widget(
        Paragraph::new(format!(" Status: {}", app.status()))
            .style(Style::new().fg(Color::Black).bg(ACCENT)),
        status,
    );
    frame.render_widget(
        Paragraph::new(" 1-4 / Tab / Pfeile: Ansicht wechseln   q: Beenden")
            .style(Style::new().fg(Color::DarkGray)),
        help,
    );
}

fn draw_header(frame: &mut Frame, area: Rect, app: &App) {
    let titles = View::ALL.map(|view| format!("{} {}", view.index() + 1, view.title()));
    frame.render_widget(
        Tabs::new(titles)
            .select(app.view().index())
            .highlight_style(Style::new().fg(ACCENT).add_modifier(Modifier::BOLD))
            .block(Block::bordered().title(format!(" {APP_NAME} v{APP_VERSION} "))),
        area,
    );
}

fn draw_panel(frame: &mut Frame, area: Rect, title: &str, lines: Vec<Line>) {
    frame.render_widget(
        Paragraph::new(lines)
            .wrap(Wrap { trim: false })
            .block(Block::bordered().title(format!(" {title} "))),
        area,
    );
}

fn draw_dashboard(frame: &mut Frame, area: Rect, app: &App) {
    let mut lines = vec![
        Line::from(format!("Backup-Ziel: {}", app.config.backup_root.display())),
        Line::from(format!("Erkannte Laufwerke: {}", app.disks.len())),
        Line::default(),
    ];
    if app.disks.is_empty() {
        lines.push(Line::from(
            "[Platzhalter] Hier erscheinen Laufwerke und Partitionen.",
        ));
    }
    lines.extend(app.disks.iter().map(|disk| {
        Line::from(format!(
            "{}  {}  {} Bytes",
            disk.path.display(),
            disk.model.as_deref().unwrap_or("unbekanntes Modell"),
            disk.size_bytes
        ))
    }));
    draw_panel(frame, area, "Dashboard", lines);
}

fn draw_backup(frame: &mut Frame, area: Rect, app: &App) {
    let lines = vec![
        Line::from("[Platzhalter] Quelle und Partitionen wählen, Backup starten."),
        Line::from(format!("Ziel: {}", app.config.backup_root.display())),
    ];
    draw_panel(frame, area, "Backup", lines);
}

fn draw_restore(frame: &mut Frame, area: Rect) {
    let lines = vec![
        Line::from("[Platzhalter] Backup und Ziel-Laufwerk wählen, Restore starten."),
        Line::from("Boot-Medium und Laufwerke mit unklarem Status bleiben gesperrt."),
    ];
    draw_panel(frame, area, "Restore", lines);
}

fn draw_logs(frame: &mut Frame, area: Rect, app: &App) {
    // Zwei Zeilen gehen für den Rahmen ab.
    let visible = usize::from(area.height.saturating_sub(2));
    let lines = app
        .logs
        .tail(visible)
        .into_iter()
        .map(|entry| {
            let color = match entry.level {
                LogLevel::Debug => Color::DarkGray,
                LogLevel::Info => Color::Reset,
                LogLevel::Warn => Color::Yellow,
                LogLevel::Error => Color::Red,
            };
            Line::styled(
                format!("{:<5} {}", entry.level, entry.message),
                Style::new().fg(color),
            )
        })
        .collect();
    draw_panel(frame, area, "Logs", lines);
}
