use std::fs;

use super::*;
use crate::models::{DiskKind, Health};

fn disk(path: &str) -> Disk {
    Disk {
        path: path.into(),
        model: "Testlaufwerk".into(),
        serial: Some("S1".into()),
        kind: DiskKind::Ssd,
        size_bytes: 1000,
        unallocated_bytes: 0,
        temperature_celsius: None,
        usb_mbps: None,
        health: Health::Unknown,
        lock: None,
        in_use: false,
        partitions: Vec::new(),
    }
}

fn stored(file: &str) -> StoredFile {
    StoredFile {
        file: file.into(),
        stored_bytes: 1,
        sha256: "00".into(),
    }
}

fn manifest() -> Manifest {
    Manifest {
        format_version: MANIFEST_FORMAT_VERSION,
        tool_version: "0.1.0".into(),
        created_at_unix: 1_766_600_000,
        encrypted: false,
        source: SourceDisk {
            model: "Testlaufwerk".into(),
            serial: None,
            size_bytes: 1000,
            sector_size: 512,
        },
        partition_table: Some(stored("partition-table.sfdisk.zst")),
        boot_area: Some(stored("boot-area.bin.zst")),
        images: vec![PartitionImage {
            number: 1,
            label: None,
            filesystem: Some("ext4".into()),
            size_bytes: 900,
            content: Content::Partclone,
            data_bytes: 100,
            stored: stored("partition-1.img.zst"),
        }],
    }
}

#[test]
fn restore_refuses_unsafe_targets() {
    let code = |d: &Disk| check_restore_target(d, "/dev/sdb", 1000).map_err(|e| e.code);
    assert_eq!(code(&disk("/dev/sda")), Ok(()));
    assert_eq!(code(&disk("/dev/sdb")), Err(ErrorCode::SameDisk));
    for lock in [
        LockReason::BootMedium,
        LockReason::BootMediumUnknown,
        LockReason::ReadOnly,
    ] {
        let locked = Disk {
            lock: Some(lock),
            ..disk("/dev/sda")
        };
        assert_eq!(code(&locked), Err(ErrorCode::Locked));
    }
    let used = Disk {
        in_use: true,
        ..disk("/dev/sda")
    };
    assert_eq!(code(&used), Err(ErrorCode::InUse));
    let small = Disk {
        size_bytes: 999,
        ..disk("/dev/sda")
    };
    assert_eq!(code(&small), Err(ErrorCode::TooSmall));
}

#[test]
fn backup_refuses_boot_stick_and_source_as_target() {
    let code = |s: &Disk, t: &Disk| check_backup_target(s, t).map_err(|e| e.code);
    let (a, b) = (disk("/dev/sda"), disk("/dev/sdb"));
    let stick = Disk {
        lock: Some(LockReason::BootMedium),
        ..disk("/dev/sdc")
    };
    assert_eq!(code(&a, &b), Ok(()));
    assert_eq!(code(&a, &a), Err(ErrorCode::SameDisk));
    assert_eq!(code(&a, &stick), Err(ErrorCode::Locked));
    assert_eq!(code(&stick, &a), Err(ErrorCode::Locked));
}

#[test]
fn swapped_drive_is_not_accepted() {
    let wanted = DiskRef {
        path: "/dev/sda".into(),
        model: "Testlaufwerk".into(),
        serial: Some("S1".into()),
        size_bytes: 1000,
    };
    assert!(find_disk(&[disk("/dev/sda")], &wanted).is_ok());
    let other = Disk {
        serial: Some("S2".into()),
        ..disk("/dev/sda")
    };
    let error = find_disk(&[other], &wanted).unwrap_err();
    assert_eq!(error.code, ErrorCode::DiskChanged);
}

#[test]
fn manifest_roundtrip_and_untrusted_input() {
    let good = manifest();
    let json = serde_json::to_string(&good).unwrap();
    assert_eq!(Manifest::from_json(&json).unwrap(), good);

    let code = |m: &Manifest| {
        Manifest::from_json(&serde_json::to_string(m).unwrap())
            .unwrap_err()
            .code
    };
    let mut newer = manifest();
    newer.format_version += 1;
    assert_eq!(code(&newer), ErrorCode::ImageUnsupported);
    for name in ["../../etc/passwd", "/dev/sda", "", ".."] {
        let mut bad = manifest();
        bad.images[0].stored.file = name.into();
        assert_eq!(code(&bad), ErrorCode::ImageCorrupt, "{name}");
    }
    let mut twice = manifest();
    twice.images.push(twice.images[0].clone());
    assert_eq!(code(&twice), ErrorCode::ImageCorrupt);
    let mut whole_disk_with_table = manifest();
    whole_disk_with_table.images[0].number = 0;
    assert_eq!(code(&whole_disk_with_table), ErrorCode::ImageCorrupt);
}

#[test]
fn image_files_survive_compression_and_encryption() {
    let dir = std::env::temp_dir().join(format!("diskreap-test-{}", std::process::id()));
    fs::create_dir(&dir).unwrap();
    let data: Vec<u8> = (0..3_000_000u32).map(|i| (i / 7) as u8).collect();
    let right = SecretString::from("richtige Passphrase".to_owned());
    let wrong = SecretString::from("falsche Passphrase".to_owned());
    for (name, passphrase) in [("offen", None), ("geheim", Some(&right))] {
        let mut writer = ImageWriter::create(&dir, name, 3, passphrase).unwrap();
        writer.write_all(&data).unwrap();
        let stored = writer.finish().unwrap();

        let file = fs::read(dir.join(&stored.file)).unwrap();
        assert_eq!(file.len() as u64, stored.stored_bytes);
        assert_eq!(stream::hex(&Sha256::digest(&file)), stored.sha256);

        let mut back = Vec::new();
        stream::open_image(&dir, &stored, passphrase)
            .unwrap()
            .read_to_end(&mut back)
            .unwrap();
        assert!(back == data);
        if passphrase.is_some() {
            let error = stream::open_image(&dir, &stored, Some(&wrong))
                .err()
                .unwrap();
            assert_eq!(error.code, ErrorCode::WrongPassphrase);
        }
    }
    fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn partition_table_is_adapted_to_the_target() {
    let dump = "label: gpt\nlabel-id: ABC\ndevice: /dev/sda\nunit: sectors\nfirst-lba: 34\nlast-lba: 999\nsector-size: 512\n\n/dev/sda1 : start=        2048, size=     1024, type=X\n/dev/sda2 : start=        4096, size=     1024, type=X\n";
    let table = tools::portable_table(dump);
    assert!(!table.contains("device:") && !table.contains("last-lba:"));
    assert!(table.contains("label-id: ABC") && table.contains("/dev/sda2 : start="));
    assert_eq!(tools::first_partition_start(dump), Some(2048));
    assert!(!tools::is_dos_table(dump) && tools::is_dos_table("label: dos\n"));
    assert_eq!(tools::partition_path("/dev/sda", 2), "/dev/sda2");
    assert_eq!(tools::partition_path("/dev/nvme0n1", 2), "/dev/nvme0n1p2");
}

#[test]
fn used_bytes_come_from_the_partclone_header() {
    let mut header = [0; tools::PARTCLONE_HEADER];
    header[..16].copy_from_slice(b"partclone-image\0");
    header[30..34].copy_from_slice(b"0002");
    header[76..84].copy_from_slice(&1000u64.to_le_bytes());
    header[84..88].copy_from_slice(&4096u32.to_le_bytes());
    assert_eq!(tools::used_bytes(&header), Some(4_096_000));
    header[33] = b'1';
    assert_eq!(tools::used_bytes(&header), None);
}

#[test]
fn folder_names_are_safe_and_sortable() {
    assert_eq!(
        folder_name("Samsung SSD 990/PRO", 0),
        "Samsung-SSD-990-PRO_1970-01-01_00-00-00"
    );
    assert_eq!(folder_name("", 0), "Disk_1970-01-01_00-00-00");
}
