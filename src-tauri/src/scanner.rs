//! Laufwerkserkennung über `lsblk`. Liest ausschließlich, schreibt nie.

use std::{fs, path::Path, process::Command};

use serde::{Deserialize, Deserializer};

use crate::models::{
    DataSource, Disk, DiskKind, DiskReport, Health, LockReason, MockCode, Partition,
};

mod mock;

const COLUMNS: &str = "NAME,PATH,TYPE,SIZE,MODEL,SERIAL,TRAN,ROTA,RM,RO,FSTYPE,LABEL,PARTLABEL,UUID,PARTTYPE,FSUSED,MOUNTPOINTS";
const EFI_PARTTYPES: [&str; 2] = ["c12a7328-f81f-11d2-ba4b-00a0c93ec93b", "0xef"];
/// Kleinere Lücken entstehen durch Ausrichtung und werden nicht angezeigt.
const MIN_UNALLOCATED: u64 = 64 * 1024 * 1024;

#[derive(Debug, thiserror::Error)]
pub enum ScanError {
    #[error("lsblk konnte nicht gestartet werden: {0}")]
    Io(#[from] std::io::Error),
    #[error("lsblk meldet einen Fehler: {0}")]
    Lsblk(String),
    #[error("lsblk-Ausgabe nicht lesbar: {0}")]
    Json(#[from] serde_json::Error),
}

/// Scannt das System und weicht bei Bedarf auf Beispieldaten aus.
/// `DISKREAP_MOCK=1` erzwingt Beispieldaten, `DISKREAP_MOCK=0` verbietet sie.
pub fn report() -> DiskReport {
    let boot = BootInfo::read();
    let setting = std::env::var("DISKREAP_MOCK").ok();
    select_report(setting.as_deref(), &boot, || scan(&boot))
}

/// Läuft DiskReap vom Live-Stick?
pub fn is_live() -> bool {
    BootInfo::read().live
}

/// Die echten Laufwerke, frisch eingelesen und nie durch Beispieldaten ersetzt.
pub fn live_disks() -> Result<Vec<Disk>, ScanError> {
    scan(&BootInfo::read())
}

/// Dateisystem direkt auf einem Laufwerk ohne Partitionen.
pub fn filesystem_of(path: &str) -> Option<String> {
    let output = Command::new("lsblk")
        .args(["--nodeps", "--noheadings", "--output", "FSTYPE", path])
        .output()
        .ok()?;
    clean(&String::from_utf8(output.stdout).ok())
}

fn select_report(
    setting: Option<&str>,
    boot: &BootInfo,
    scan: impl FnOnce() -> Result<Vec<Disk>, ScanError>,
) -> DiskReport {
    let mock = |code: MockCode, reason: String| DiskReport {
        source: DataSource::Mock,
        mock_reason: Some(reason),
        mock_code: Some(code),
        live_system: boot.live,
        disks: mock::disks(),
    };
    if setting == Some("1") {
        return mock(
            MockCode::Forced,
            "Beispieldaten per DISKREAP_MOCK=1 aktiviert".into(),
        );
    }
    // Auf dem Live-Stick wären erfundene Laufwerke gefährlich irreführend.
    let mock_allowed = setting != Some("0") && !boot.live;

    let result = scan();
    let reason = match &result {
        Err(err) => Some((MockCode::ScanFailed, err.to_string())),
        Ok(disks) if disks.iter().all(|d| d.partitions.is_empty()) => Some((
            MockCode::NoPartitions,
            "Keine partitionierten Laufwerke gefunden (typisch für WSL)".into(),
        )),
        Ok(_) => None,
    };
    match reason {
        Some((code, reason)) if mock_allowed => mock(code, reason),
        _ => DiskReport {
            source: DataSource::System,
            mock_reason: None,
            mock_code: None,
            live_system: boot.live,
            disks: result.unwrap_or_else(|err| {
                eprintln!("Laufwerks-Scan fehlgeschlagen: {err}");
                Vec::new()
            }),
        },
    }
}

pub fn is_wsl() -> bool {
    fs::read_to_string("/proc/version").is_ok_and(|v| v.to_lowercase().contains("microsoft"))
}

fn scan(boot: &BootInfo) -> Result<Vec<Disk>, ScanError> {
    let output = Command::new("lsblk")
        .args(["--json", "--bytes", "--output", COLUMNS])
        .env("LC_ALL", "C")
        .output()?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(ScanError::Lsblk(stderr.trim().to_owned()));
    }
    let mut disks = parse(&output.stdout, boot)?;
    for disk in &mut disks {
        disk.temperature_celsius = read_temperature(&disk.path);
        disk.usb_mbps = read_usb_speed(&disk.path);
    }
    Ok(disks)
}

/// Informationen über den Live-Boot aus der Kernel-Kommandozeile.
///
/// Mit `copytoram` ist der Stick nach dem Start nicht mehr gemountet,
/// deshalb wird er über seine Dateisystem-UUID erkannt.
#[derive(Debug, Default, PartialEq, Eq)]
struct BootInfo {
    live: bool,
    medium_uuid: Option<String>,
}

impl BootInfo {
    fn read() -> Self {
        Self::from_cmdline(&fs::read_to_string("/proc/cmdline").unwrap_or_default())
    }

    fn from_cmdline(cmdline: &str) -> Self {
        let value = |key: &str| {
            cmdline
                .split_whitespace()
                .find_map(|arg| arg.strip_prefix(key)?.strip_prefix('='))
        };
        Self {
            live: value("archisobasedir").is_some() || value("archisosearchuuid").is_some(),
            medium_uuid: value("archisosearchuuid").map(str::to_owned),
        }
    }
}

#[derive(Deserialize)]
struct LsblkOutput {
    blockdevices: Vec<Device>,
}

#[derive(Deserialize)]
struct Device {
    name: String,
    path: String,
    #[serde(rename = "type")]
    kind: String,
    #[serde(default, deserialize_with = "lenient_u64")]
    size: Option<u64>,
    model: Option<String>,
    serial: Option<String>,
    tran: Option<String>,
    #[serde(default, deserialize_with = "lenient_bool")]
    rota: bool,
    #[serde(default, deserialize_with = "lenient_bool")]
    rm: bool,
    #[serde(default, deserialize_with = "lenient_bool")]
    ro: bool,
    fstype: Option<String>,
    label: Option<String>,
    partlabel: Option<String>,
    uuid: Option<String>,
    parttype: Option<String>,
    #[serde(default, deserialize_with = "lenient_u64")]
    fsused: Option<u64>,
    // lsblk liefert für nicht eingehängte Geräte je nach Version [] oder [null].
    #[serde(default)]
    mountpoints: Vec<Option<String>>,
    #[serde(default)]
    children: Vec<Device>,
}

/// Je nach lsblk-Version kommen Zahlen und Wahrheitswerte auch als Text.
#[derive(Deserialize)]
#[serde(untagged)]
enum Scalar {
    Bool(bool),
    Number(u64),
    Text(String),
}

fn lenient_u64<'de, D: Deserializer<'de>>(d: D) -> Result<Option<u64>, D::Error> {
    Ok(match Option::<Scalar>::deserialize(d)? {
        Some(Scalar::Number(n)) => Some(n),
        Some(Scalar::Text(s)) => s.trim().parse().ok(),
        _ => None,
    })
}

fn lenient_bool<'de, D: Deserializer<'de>>(d: D) -> Result<bool, D::Error> {
    Ok(match Option::<Scalar>::deserialize(d)? {
        Some(Scalar::Bool(b)) => b,
        Some(Scalar::Number(n)) => n != 0,
        Some(Scalar::Text(s)) => s == "1" || s == "true",
        None => false,
    })
}

impl Device {
    /// Das Gerät selbst und alle darunterliegenden (Partitionen, LUKS, LVM).
    fn tree(&self) -> Vec<&Device> {
        let mut all = vec![self];
        for child in &self.children {
            all.extend(child.tree());
        }
        all
    }

    fn mounts(&self) -> Vec<String> {
        let mut mounts: Vec<String> = self
            .tree()
            .iter()
            .flat_map(|d| d.mountpoints.iter().flatten().cloned())
            // Die Engine hängt nur kurz ein und weiß selbst, was sie gerade benutzt.
            .filter(|m| m != crate::engine::mount::MOUNT_POINT)
            .collect();
        mounts.sort();
        mounts.dedup();
        mounts
    }

    fn is_boot_medium(&self, boot: &BootInfo) -> bool {
        self.tree().iter().any(|d| {
            (boot.medium_uuid.is_some() && d.uuid == boot.medium_uuid)
                || d.mountpoints
                    .iter()
                    .flatten()
                    .any(|m| m == "/run/archiso/bootmnt")
        })
    }
}

fn parse(json: &[u8], boot: &BootInfo) -> Result<Vec<Disk>, ScanError> {
    let devices: Vec<Device> = serde_json::from_slice::<LsblkOutput>(json)?
        .blockdevices
        .into_iter()
        .filter(|d| d.kind == "disk" && d.size.unwrap_or(0) > 0 && !d.name.starts_with("zram"))
        .collect();
    let medium_found = devices.iter().any(|d| d.is_boot_medium(boot));

    Ok(devices
        .iter()
        .map(|device| {
            let lock = if device.is_boot_medium(boot) {
                Some(LockReason::BootMedium)
            } else if boot.live && !medium_found {
                Some(LockReason::BootMediumUnknown)
            } else if device.ro {
                Some(LockReason::ReadOnly)
            } else {
                None
            };
            to_disk(device, lock)
        })
        .collect())
}

fn to_disk(device: &Device, lock: Option<LockReason>) -> Disk {
    let size_bytes = device.size.unwrap_or(0);
    let partitions: Vec<Partition> = device
        .children
        .iter()
        .filter(|c| c.kind == "part")
        .map(to_partition)
        .collect();
    let allocated: u64 = partitions.iter().map(|p| p.size_bytes).sum();
    // Ein Dateisystem direkt auf dem Laufwerk belegt es komplett.
    let unallocated = if partitions.is_empty() && device.fstype.is_some() {
        0
    } else {
        size_bytes.saturating_sub(allocated)
    };

    Disk {
        path: device.path.clone(),
        model: clean(&device.model).unwrap_or_default(),
        serial: clean(&device.serial),
        kind: disk_kind(device),
        size_bytes,
        unallocated_bytes: if unallocated >= MIN_UNALLOCATED {
            unallocated
        } else {
            0
        },
        temperature_celsius: None,
        usb_mbps: None,
        health: Health::Unknown,
        lock,
        in_use: !device.mounts().is_empty(),
        partitions,
    }
}

fn to_partition(device: &Device) -> Partition {
    let is_efi = device
        .parttype
        .as_deref()
        .is_some_and(|t| EFI_PARTTYPES.contains(&t.to_lowercase().as_str()));
    Partition {
        path: device.path.clone(),
        label: clean(&device.label).or_else(|| clean(&device.partlabel)),
        filesystem: clean(&device.fstype),
        uuid: clean(&device.uuid),
        is_efi,
        size_bytes: device.size.unwrap_or(0),
        used_bytes: device.fsused,
        mount_points: device.mounts(),
    }
}

fn disk_kind(device: &Device) -> DiskKind {
    match device.tran.as_deref() {
        Some("usb") => DiskKind::Usb,
        Some("nvme") => DiskKind::Nvme,
        _ if device.name.starts_with("nvme") => DiskKind::Nvme,
        _ if device.rm => DiskKind::Usb,
        _ if device.rota => DiskKind::Hdd,
        _ => DiskKind::Ssd,
    }
}

fn clean(value: &Option<String>) -> Option<String> {
    let trimmed = value.as_deref()?.trim();
    (!trimmed.is_empty()).then(|| trimmed.to_owned())
}

/// Ausgehandeltes Tempo der USB-Verbindung. Ein Hub oder Kabel kann es stark senken.
fn read_usb_speed(disk_path: &str) -> Option<u32> {
    let name = Path::new(disk_path).file_name()?;
    let device = fs::canonicalize(Path::new("/sys/block").join(name)).ok()?;
    // Das nächste übergeordnete Gerät mit `speed` ist das USB-Laufwerk selbst.
    device
        .ancestors()
        .filter(|dir| dir.join("busnum").exists())
        .find_map(|dir| fs::read_to_string(dir.join("speed")).ok())?
        .trim()
        .parse()
        .ok()
}

/// Temperatur aus dem hwmon-Treiber des Kernels (NVMe oder `drivetemp`).
fn read_temperature(disk_path: &str) -> Option<i32> {
    let name = Path::new(disk_path).file_name()?;
    let device = Path::new("/sys/block").join(name).join("device");
    // NVMe legt hwmonN direkt ab, SATA unterhalb von hwmon/.
    [device.join("hwmon"), device]
        .iter()
        .filter_map(|dir| fs::read_dir(dir).ok())
        .flatten()
        .flatten()
        .find_map(|entry| fs::read_to_string(entry.path().join("temp1_input")).ok())?
        .trim()
        .parse::<i32>()
        .ok()
        .map(|millidegrees| millidegrees / 1000)
}

#[cfg(test)]
mod tests;
