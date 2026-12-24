//! Partitionen ein- und wieder aushängen. Außerhalb eines Vorgangs ist nichts
//! eingehängt, Laufwerke lassen sich dann jederzeit abziehen.

use std::{
    fs::{self, File},
    io::Read,
    path::{Path, PathBuf},
    process::Command,
};

use super::error::{Error, ErrorCode, Result};
use crate::models::Partition;

/// Nicht unter /run/diskreap: Diesen Ordner löscht systemd beim Beenden des Dienstes.
pub const MOUNT_POINT: &str = "/mnt/diskreap";

#[derive(Debug)]
pub struct Mounted {
    active: bool,
}

/// Optionen, mit denen das Einhängen zum Lesen wirklich nichts schreibt. Sonst
/// spielen die meisten Dateisysteme dabei ihr Journal ein.
fn read_only_options(filesystem: &str) -> Option<&'static str> {
    Some(match filesystem {
        "ext3" | "ext4" => "ro,noload",
        "xfs" => "ro,norecovery,nouuid",
        "btrfs" => "ro,rescue=nologreplay",
        "f2fs" => "ro,norecovery",
        "ext2" | "ntfs" | "exfat" => "ro",
        _ => return None,
    })
}

impl Mounted {
    pub fn read_only(partition: &Partition) -> Result<Self> {
        let filesystem = partition.filesystem.as_deref().unwrap_or_default();
        let options = read_only_options(filesystem)
            .ok_or_else(|| Error::new(ErrorCode::UnsupportedTarget, filesystem))?;
        Self::mount(partition, options)
    }

    pub fn writable(partition: &Partition) -> Result<Self> {
        // Ein schlafendes Windows hält Teile des Dateisystems im Arbeitsspeicher.
        // Schreiben würde es beschädigen.
        let reader = Self::read_only(partition)?;
        if partition.filesystem.as_deref() == Some("ntfs") && is_hibernated(reader.path()) {
            return Err(ErrorCode::Hibernated.into());
        }
        reader.close()?;
        let options = match partition.filesystem.as_deref() {
            Some("xfs") => "rw,nouuid",
            _ => "rw",
        };
        Self::mount(partition, options)
    }

    fn mount(partition: &Partition, options: &str) -> Result<Self> {
        fs::create_dir_all(MOUNT_POINT)?;
        let filesystem = match partition.filesystem.as_deref() {
            Some("ntfs") => "ntfs3",
            other => other.unwrap_or("auto"),
        };
        let output = Command::new("mount")
            .args(["-t", filesystem, "-o"])
            .arg(format!("{options},nosuid,nodev,noexec"))
            .args(["--", &partition.path, MOUNT_POINT])
            .env("LC_ALL", "C")
            .output()?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(Error::new(ErrorCode::MountFailed, stderr.trim()));
        }
        Ok(Self { active: true })
    }

    pub fn path(&self) -> &'static Path {
        Path::new(MOUNT_POINT)
    }

    /// Schreibt alles auf den Datenträger und meldet, falls das misslingt.
    pub fn close(mut self) -> Result<()> {
        self.active = false;
        let output = Command::new("umount").arg(MOUNT_POINT).output()?;
        if output.status.success() {
            return Ok(());
        }
        detach();
        let stderr = String::from_utf8_lossy(&output.stderr);
        Err(Error::new(ErrorCode::MountFailed, stderr.trim()))
    }
}

impl Drop for Mounted {
    fn drop(&mut self) {
        if self.active {
            detach();
        }
    }
}

/// Hängt auch dann aus, wenn das Laufwerk schon abgezogen ist.
fn detach() {
    let done = |args: &[&str]| {
        Command::new("umount")
            .args(args)
            .arg(MOUNT_POINT)
            .output()
            .is_ok_and(|o| o.status.success())
    };
    if !done(&[]) && !done(&["--lazy"]) {
        eprintln!("{MOUNT_POINT} ließ sich nicht aushängen");
    }
}

/// Räumt auf, falls DiskReap während eines Vorgangs abgestürzt ist.
pub fn clean_up() {
    let mounted = fs::read_to_string("/proc/mounts").is_ok_and(|mounts| {
        mounts
            .lines()
            .any(|line| line.split(' ').nth(1) == Some(MOUNT_POINT))
    });
    if mounted {
        detach();
    }
}

fn is_hibernated(root: &Path) -> bool {
    let Some(file) = find_ignoring_case(root, "hiberfil.sys") else {
        return false;
    };
    let mut magic = [0; 4];
    match File::open(file).and_then(|mut f| f.read_exact(&mut magic)) {
        Ok(()) => magic.eq_ignore_ascii_case(b"hibr"),
        // Leer heißt wach, unlesbar heißt lieber nicht schreiben.
        Err(err) => err.kind() != std::io::ErrorKind::UnexpectedEof,
    }
}

fn find_ignoring_case(dir: &Path, name: &str) -> Option<PathBuf> {
    fs::read_dir(dir)
        .ok()?
        .flatten()
        .find(|e| e.file_name().eq_ignore_ascii_case(name))
        .map(|e| e.path())
}
