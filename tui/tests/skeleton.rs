//! Smoke-Tests für das Grundgerüst. Greifen auf keine echten Laufwerke zu.

use std::{path::PathBuf, sync::mpsc};

use diskreap::{
    config::{APP_VERSION, Config, LogBuffer, LogLevel},
    engine::{
        BackupJob, CancelToken, Engine, EngineError, Operation, ProgressEvent, RestoreJob,
        StubEngine,
    },
    manifest::{MANIFEST_FORMAT_VERSION, Manifest, ManifestError},
    scanner::{BootMediumStatus, Disk, GuardError, Partition, WritableTarget},
    ui::{App, View, draw},
};
use ratatui::{
    Terminal,
    backend::TestBackend,
    crossterm::event::{KeyCode, KeyEvent, KeyModifiers},
};

fn disk() -> Disk {
    Disk {
        path: "/dev/test".into(),
        stable_id: Some("test-serial".into()),
        model: Some("Testlaufwerk".into()),
        size_bytes: 1 << 30,
        sector_size: 512,
        removable: false,
        read_only: false,
        boot_medium: BootMediumStatus::NotBootMedium,
        partition_table: None,
        partitions: vec![Partition {
            path: "/dev/test1".into(),
            number: 1,
            start_bytes: 1 << 20,
            size_bytes: 1 << 29,
            filesystem: Some("ext4".into()),
            label: None,
            uuid: None,
            mount_points: vec![],
        }],
        mount_points: vec![],
    }
}

fn app() -> (App, mpsc::Sender<ProgressEvent>) {
    let (tx, rx) = mpsc::channel();
    let logs = LogBuffer::new(LogLevel::Info);
    (App::new(Config::default(), logs, vec![disk()], rx), tx)
}

fn press(app: &mut App, code: KeyCode) {
    app.handle_key(KeyEvent::new(code, KeyModifiers::NONE));
}

#[test]
fn dummy() {
    assert_eq!(APP_VERSION, env!("CARGO_PKG_VERSION"));
}

#[test]
fn guard_blocks_unsafe_targets() {
    let path = PathBuf::from("/dev/test");
    let check = |change: fn(&mut Disk)| {
        let mut disk = disk();
        change(&mut disk);
        WritableTarget::try_from(disk).map(|_| ())
    };

    assert_eq!(check(|_| {}), Ok(()));
    assert_eq!(
        check(|d| d.boot_medium = BootMediumStatus::BootMedium),
        Err(GuardError::BootMedium(path.clone()))
    );
    assert_eq!(
        check(|d| d.boot_medium = BootMediumStatus::default()),
        Err(GuardError::BootStatusUnknown(path.clone()))
    );
    assert_eq!(
        check(|d| d.read_only = true),
        Err(GuardError::ReadOnly(path.clone()))
    );
    assert_eq!(
        check(|d| d.mount_points.push("/mnt".into())),
        Err(GuardError::Mounted(path))
    );
    assert_eq!(
        check(|d| d.partitions[0].mount_points.push("/mnt".into())),
        Err(GuardError::Mounted("/dev/test1".into()))
    );
}

#[test]
fn stub_engine_never_reports_success() {
    let (tx, _rx) = mpsc::channel();
    let cancel = CancelToken::default();
    let backup = BackupJob {
        source: disk(),
        partitions: vec![1],
        destination: "/nonexistent".into(),
        verify_after: true,
    };
    let restore = RestoreJob {
        backup_dir: "/nonexistent".into(),
        target: disk().try_into().unwrap(),
    };
    assert!(matches!(
        StubEngine.backup(&backup, &tx, &cancel),
        Err(EngineError::NotImplemented(Operation::Backup))
    ));
    assert!(matches!(
        StubEngine.restore(&restore, &tx, &cancel),
        Err(EngineError::NotImplemented(Operation::Restore))
    ));
}

#[test]
fn manifest_roundtrip_and_version_check() {
    let manifest = Manifest {
        format_version: MANIFEST_FORMAT_VERSION,
        tool_version: APP_VERSION.into(),
        created_at_unix: 0,
        source: disk(),
        images: vec![],
    };
    let json = manifest.to_json().unwrap();
    assert_eq!(Manifest::from_json(&json).unwrap(), manifest);
    assert!(matches!(
        Manifest::from_json(r#"{"format_version": 999}"#),
        Err(ManifestError::UnsupportedVersion { found: 999, .. })
    ));
}

#[test]
fn every_view_renders_and_navigation_wraps() {
    let (mut app, _tx) = app();
    let mut terminal = Terminal::new(TestBackend::new(80, 24)).unwrap();
    for view in View::ALL {
        assert_eq!(app.view(), view);
        terminal.draw(|frame| draw(frame, &app)).unwrap();
        let screen = terminal.backend().to_string();
        assert!(screen.contains("DiskReap"));
        // Der Titel steht im Tab und zusätzlich im Rahmen der aktiven Ansicht.
        assert_eq!(screen.matches(view.title()).count().min(2), 2);
        press(&mut app, KeyCode::Tab);
    }
    assert_eq!(app.view(), View::Dashboard);
    press(&mut app, KeyCode::Left);
    assert_eq!(app.view(), View::Logs);
}

#[test]
fn progress_updates_status_and_q_quits() {
    let (mut app, tx) = app();
    tx.send(ProgressEvent::Advanced {
        done_bytes: 1,
        total_bytes: 4,
    })
    .unwrap();
    app.drain_progress();
    assert_eq!(app.status(), "Fortschritt: 25 %");
    assert!(!app.should_quit());
    press(&mut app, KeyCode::Char('q'));
    assert!(app.should_quit());
}
