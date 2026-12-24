//! DiskReap: Bare-Metal-Backup und -Restore von einem Live-USB-Stick.
//!
//! Abhängigkeitsrichtung: `ui` -> `engine` -> `manifest` -> `scanner`.
//! `config` ist von überall nutzbar, `ui` wird von keinem Modul importiert.

pub mod config;
pub mod engine;
pub mod manifest;
pub mod scanner;
pub mod ui;
