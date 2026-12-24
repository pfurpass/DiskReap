//! Aufrufe von partclone und sfdisk sowie Angaben aus /sys.

use std::{
    fs,
    io::{self, Read, Write},
    path::Path,
    process::{Child, ChildStdin, ChildStdout, Command, Output, Stdio},
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};

use super::error::{Error, ErrorCode, Result};

/// Länge des Kopfs, mit dem jedes Image von partclone beginnt (Format 0002).
pub const PARTCLONE_HEADER: usize = 88;

/// partclone-Variante, die nur die belegten Blöcke des Dateisystems liest.
pub fn partclone_for(filesystem: &str) -> Option<&'static str> {
    Some(match filesystem {
        "ext2" | "ext3" | "ext4" => "partclone.extfs",
        "btrfs" => "partclone.btrfs",
        "xfs" => "partclone.xfs",
        "f2fs" => "partclone.f2fs",
        "ntfs" => "partclone.ntfs",
        "vfat" => "partclone.fat",
        "exfat" => "partclone.exfat",
        "hfsplus" => "partclone.hfsp",
        _ => return None,
    })
}

/// Belegte Bytes laut Kopf des Images: Anzahl belegter Blöcke mal Blockgröße.
pub fn used_bytes(header: &[u8; PARTCLONE_HEADER]) -> Option<u64> {
    if !header.starts_with(b"partclone-image\0") || &header[30..34] != b"0002" {
        return None;
    }
    let used = u64::from_le_bytes(header[76..84].try_into().ok()?);
    let block = u32::from_le_bytes(header[84..88].try_into().ok()?);
    used.checked_mul(block.into())
}

/// Ein laufendes partclone. Wird es vorzeitig verworfen, endet auch das Programm.
pub struct Partclone {
    program: &'static str,
    child: Child,
    stderr: Option<JoinHandle<String>>,
}

impl Partclone {
    pub fn save(program: &'static str, device: &str) -> Result<(Self, ChildStdout)> {
        let mut child = Command::new(program)
            // Ohne eigene Prüfsummen (-a0): zstd und SHA-256 decken das schneller ab.
            .args(["-c", "-q", "-a0", "-L", "/var/log/partclone.log"])
            .args(["-s", device, "-o", "-"])
            .env("LC_ALL", "C")
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()?;
        let stdout = child.stdout.take().ok_or(ErrorCode::ToolFailed)?;
        Ok((Self::watch(program, child), stdout))
    }

    pub fn restore(device: &str) -> Result<(Self, ChildStdin)> {
        let program = "partclone.restore";
        let mut child = Command::new(program)
            .args(["-q", "-L", "/var/log/partclone.log"])
            .args(["-s", "-", "-o", device])
            .env("LC_ALL", "C")
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()?;
        let stdin = child.stdin.take().ok_or(ErrorCode::ToolFailed)?;
        Ok((Self::watch(program, child), stdin))
    }

    fn watch(program: &'static str, mut child: Child) -> Self {
        // Laufend lesen, sonst bleibt partclone an einer vollen Pipe hängen.
        let stderr = child.stderr.take().map(|mut pipe| {
            thread::spawn(move || {
                let mut tail = Vec::new();
                let mut buf = [0; 4096];
                while let Ok(n @ 1..) = pipe.read(&mut buf) {
                    tail.extend_from_slice(&buf[..n]);
                    let excess = tail.len().saturating_sub(16 * 1024);
                    tail.drain(..excess);
                }
                String::from_utf8_lossy(&tail).into_owned()
            })
        });
        Self {
            program,
            child,
            stderr,
        }
    }

    /// Wartet auf das Ende und meldet, was partclone zu bemängeln hatte.
    pub fn finish(mut self) -> Result<()> {
        let status = self.child.wait()?;
        let stderr = self
            .stderr
            .take()
            .and_then(|t| t.join().ok())
            .unwrap_or_default();
        if status.success() {
            return Ok(());
        }
        Err(Error::new(
            ErrorCode::ToolFailed,
            format!("{}: {}", self.program, last_lines(&stderr)),
        ))
    }
}

impl Drop for Partclone {
    fn drop(&mut self) {
        // Nach `finish` ist das Programm schon beendet, dann passiert hier nichts.
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn last_lines(text: &str) -> String {
    let lines: Vec<&str> = text
        .split(['\n', '\r'])
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .collect();
    lines[lines.len().saturating_sub(4)..].join(" | ")
}

fn check(program: &str, output: &Output) -> Result<()> {
    if output.status.success() {
        return Ok(());
    }
    let stderr = String::from_utf8_lossy(&output.stderr);
    Err(Error::new(
        ErrorCode::ToolFailed,
        format!("{program}: {}", last_lines(&stderr)),
    ))
}

pub fn dump_partition_table(disk: &str) -> Result<String> {
    let output = Command::new("sfdisk")
        .args(["--dump", disk])
        .env("LC_ALL", "C")
        .output()?;
    check("sfdisk", &output)?;
    String::from_utf8(output.stdout).map_err(|e| Error::new(ErrorCode::ToolFailed, e.to_string()))
}

/// Entfernt Angaben, die nur für das Quell-Laufwerk gelten. Ohne `last-lba` nutzt
/// eine GPT auf einem größeren Laufwerk den ganzen Platz.
pub fn portable_table(dump: &str) -> String {
    dump.lines()
        .filter(|l| !l.starts_with("device:") && !l.starts_with("last-lba:"))
        .flat_map(|l| [l, "\n"])
        .collect()
}

pub fn is_dos_table(dump: &str) -> bool {
    dump.lines().any(|l| l.trim() == "label: dos")
}

/// Erster Sektor, der zu einer Partition gehört.
pub fn first_partition_start(dump: &str) -> Option<u64> {
    dump.lines()
        .filter_map(|l| l.split_once("start=")?.1.split(',').next())
        .filter_map(|n| n.trim().parse().ok())
        .min()
}

/// Ersetzt die Partitionstabelle. Alles auf dem Laufwerk ist danach verloren.
pub fn write_partition_table(disk: &str, table: &str) -> Result<()> {
    let mut child = Command::new("sfdisk")
        .args(["--wipe", "always", "--wipe-partitions", "always", disk])
        .env("LC_ALL", "C")
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()?;
    let sent = match child.stdin.take() {
        Some(mut stdin) => stdin.write_all(table.as_bytes()),
        None => Ok(()),
    };
    check("sfdisk", &child.wait_with_output()?)?;
    Ok(sent?)
}

/// Pfad einer Partition: /dev/sda1, aber /dev/nvme0n1p1.
pub fn partition_path(disk: &str, number: u32) -> String {
    let separator = if disk.ends_with(|c: char| c.is_ascii_digit()) {
        "p"
    } else {
        ""
    };
    format!("{disk}{separator}{number}")
}

/// Wartet, bis der Kernel die neue Partition in der richtigen Größe kennt.
pub fn wait_for_partition(path: &str, size_bytes: u64) -> Result<()> {
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(15) {
        settle();
        if Path::new(path).exists() && device_size(path) == Some(size_bytes) {
            return Ok(());
        }
        thread::sleep(Duration::from_millis(250));
    }
    Err(Error::new(ErrorCode::ToolFailed, format!("sfdisk: {path}")))
}

/// Wartet, bis udev alle Änderungen an Geräten verarbeitet hat.
pub fn settle() {
    let _ = Command::new("udevadm")
        .args(["settle", "--timeout=10"])
        .output();
}

fn sys_value(device: &str, file: &str) -> Option<u64> {
    let name = Path::new(device).file_name()?;
    let path = Path::new("/sys/class/block").join(name).join(file);
    fs::read_to_string(path).ok()?.trim().parse().ok()
}

/// /sys zählt immer in 512 Byte, unabhängig von der Sektorgröße.
fn device_size(device: &str) -> Option<u64> {
    sys_value(device, "size").map(|sectors| sectors * 512)
}

pub fn partition_number(partition: &str) -> Option<u32> {
    sys_value(partition, "partition").and_then(|n| n.try_into().ok())
}

pub fn sector_size(disk: &str) -> Result<u64> {
    sys_value(disk, "queue/logical_block_size")
        .ok_or_else(|| Error::new(ErrorCode::DeviceLost, disk))
}

pub fn is_present(device: &str) -> bool {
    device_size(device).is_some_and(|size| size > 0)
}

/// Baut gerade etwas auf dem Gerät auf, etwa LVM, RAID oder LUKS?
pub fn has_holders(device: &str) -> bool {
    Path::new(device).file_name().is_some_and(|name| {
        fs::read_dir(Path::new("/sys/class/block").join(name).join("holders"))
            .is_ok_and(|mut dir| dir.next().is_some())
    })
}

/// Verwirft zwischengespeicherte Dateien, damit eine Prüfung wirklich vom
/// Datenträger liest.
pub fn drop_caches() -> io::Result<()> {
    fs::write("/proc/sys/vm/drop_caches", "1")
}
