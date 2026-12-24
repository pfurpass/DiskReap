use super::*;

const UUID: &str = "2026-12-23-10-00-00-00";

const BARE_METAL: &str = r#"{"blockdevices": [
  {"name":"loop0","path":"/dev/loop0","type":"loop","size":4096},
  {"name":"zram0","path":"/dev/zram0","type":"disk","size":4096,"mountpoints":["[SWAP]"]},
  {"name":"nvme0n1","path":"/dev/nvme0n1","type":"disk","size":1000000000000,"model":"Test NVMe  ",
   "tran":"nvme","rota":false,"rm":false,"ro":false,"mountpoints":[null],"children":[
     {"name":"nvme0n1p1","path":"/dev/nvme0n1p1","type":"part","size":500000000,"fstype":"vfat",
      "parttype":"C12A7328-F81F-11D2-BA4B-00A0C93EC93B","mountpoints":[]},
     {"name":"nvme0n1p2","path":"/dev/nvme0n1p2","type":"part","size":"600000000000",
      "fstype":"crypto_LUKS","mountpoints":[null],"children":[
        {"name":"root","path":"/dev/mapper/root","type":"crypt","size":600000000000,
         "fstype":"ext4","fsused":"1000","mountpoints":["/"]}]}]},
  {"name":"sda","path":"/dev/sda","type":"disk","size":"32000000000","model":"Stick",
   "tran":"usb","rota":"1","rm":"1","ro":"0","children":[
     {"name":"sda1","path":"/dev/sda1","type":"part","size":31999000000,"fstype":"iso9660",
      "uuid":"2026-12-23-10-00-00-00"}]}
]}"#;

const WSL: &str = r#"{"blockdevices": [
  {"name":"sda","path":"/dev/sda","type":"disk","size":407490560,"model":"Virtual Disk",
   "fstype":"ext4","ro":true,"rota":true,"rm":false,"mountpoints":[]}
]}"#;

fn live(uuid: &str) -> BootInfo {
    BootInfo::from_cmdline(&format!(
        "quiet archisobasedir=diskreap archisosearchuuid={uuid} copytoram=y"
    ))
}

fn parsed(json: &str, boot: &BootInfo) -> Vec<Disk> {
    parse(json.as_bytes(), boot).unwrap()
}

#[test]
fn parses_disks_and_partitions() {
    let disks = parsed(BARE_METAL, &BootInfo::default());
    assert_eq!(disks.len(), 2, "loop und zram werden ignoriert");

    let nvme = &disks[0];
    assert_eq!(nvme.model, "Test NVMe");
    assert_eq!(nvme.kind, DiskKind::Nvme);
    assert_eq!(nvme.unallocated_bytes, 399_500_000_000);
    assert!(nvme.partitions[0].is_efi);
    assert_eq!(nvme.partitions[1].size_bytes, 600_000_000_000);
    assert_eq!(
        nvme.partitions[1].mount_points,
        ["/"],
        "Mount unterhalb von LUKS"
    );
    assert!(nvme.in_use);

    assert_eq!(disks[1].partitions[0].uuid.as_deref(), Some(UUID));
    assert_eq!(disks[1].kind, DiskKind::Usb);
    assert_eq!(
        disks[1].unallocated_bytes, 0,
        "Ausrichtungslücken zählen nicht"
    );
    assert!(!disks[1].in_use);
}

#[test]
fn locks_boot_medium_even_when_not_mounted() {
    let disks = parsed(BARE_METAL, &live(UUID));
    assert_eq!(disks[0].lock, None);
    assert_eq!(disks[1].lock, Some(LockReason::BootMedium));
}

#[test]
fn locks_everything_when_boot_medium_is_missing() {
    let disks = parsed(BARE_METAL, &live("andere-uuid"));
    assert!(disks
        .iter()
        .all(|d| d.lock == Some(LockReason::BootMediumUnknown)));
}

#[test]
fn wsl_and_errors_fall_back_to_mock() {
    let boot = BootInfo::default();
    let wsl = select_report(None, &boot, || parse(WSL.as_bytes(), &boot));
    assert_eq!(wsl.source, DataSource::Mock);
    assert_eq!(wsl.mock_code, Some(MockCode::NoPartitions));
    assert!(wsl
        .disks
        .iter()
        .any(|d| d.lock == Some(LockReason::BootMedium)));

    let broken = select_report(None, &boot, || parse(b"kaputt", &boot));
    assert_eq!(broken.source, DataSource::Mock);
    assert_eq!(broken.mock_code, Some(MockCode::ScanFailed));

    let real = select_report(None, &boot, || parse(BARE_METAL.as_bytes(), &boot));
    assert_eq!(real.source, DataSource::System);

    let forbidden = select_report(Some("0"), &boot, || parse(WSL.as_bytes(), &boot));
    assert_eq!(forbidden.source, DataSource::System);
}

/// Die Browser-Demo zeigt dieselben Beispieldaten wie die App.
/// Nach Änderungen an `mock.rs`: `UPDATE_DEMO=1 cargo test demo_data`.
#[test]
fn demo_data_matches_mock() {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../site/demo/disks.json");
    let json = serde_json::to_string_pretty(&mock::disks()).unwrap() + "\n";
    if std::env::var_os("UPDATE_DEMO").is_some() {
        fs::write(path, &json).unwrap();
    }
    assert_eq!(fs::read_to_string(path).unwrap_or_default(), json);
}

#[test]
fn live_system_never_shows_mock_data() {
    let boot = live(UUID);
    let report = select_report(None, &boot, || parse(b"kaputt", &boot));
    assert_eq!(report.source, DataSource::System);
    assert!(report.disks.is_empty());
}
