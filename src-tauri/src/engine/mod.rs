//! Die Imaging-Engine: Backup, Prüfung und Restore ganzer Laufwerke.
//!
//! Sie arbeitet nur auf dem Live-Stick (`scanner::is_live`). Geschrieben wird
//! ausschließlich an zwei Stellen: `backup` legt einen neuen Ordner auf der
//! gewählten Partition an, `restore` überschreibt das gewählte Laufwerk. Vor dem
//! Überschreiben liest `writable_disk` die Laufwerke neu ein und prüft alle Sperren.

use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    os::unix::fs::{FileExt, OpenOptionsExt},
    panic::{self, AssertUnwindSafe},
    path::{Path, PathBuf},
    process::Command,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex, MutexGuard,
    },
    time::{Duration, Instant, SystemTime},
};

use age::secrecy::SecretString;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::{
    models::{Disk, LockReason, Partition},
    scanner,
};

mod error;
mod manifest;
pub mod mount;
mod stream;
mod tools;

pub use error::{Error, ErrorCode, Result};
use manifest::{
    Content, Manifest, PartitionImage, SourceDisk, StoredFile, MANIFEST_FORMAT_VERSION,
};
use mount::Mounted;
use stream::{ImageWriter, CHUNK};
pub use tools::settle;
use tools::Partclone;

/// Ordner auf der Ziel-Partition, in dem alle Backups liegen.
const BACKUP_DIR: &str = "DiskReap";
/// Vom Swap wird nur der Kopf mit UUID und Name gesichert, nicht der Inhalt.
const SWAP_HEADER: u64 = 4096;
/// Code des BIOS-Bootloaders im ersten Sektor, vor Kennung und Partitionstabelle.
const BOOT_CODE: usize = 440;
const FIRST_SECTOR: usize = 512;
/// Weiter reicht der Bereich nicht, in den GRUB seinen Kern hinter den MBR legt.
const MAX_BOOT_AREA: u64 = 1024 * 1024;
const O_EXCL: i32 = 0o200;
const EVENT_INTERVAL: Duration = Duration::from_millis(250);

/// Ein Laufwerk, wie es bei der Auswahl aussah. Gerätepfade können nach dem
/// Umstecken auf ein anderes Laufwerk zeigen, deshalb muss alles passen.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskRef {
    path: String,
    model: String,
    serial: Option<String>,
    size_bytes: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PartitionRef {
    path: String,
    uuid: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageRef {
    partition: PartitionRef,
    folder: String,
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Request {
    #[serde(rename_all = "camelCase")]
    Backup {
        source: DiskRef,
        target: PartitionRef,
        level: i32,
        verify: bool,
        passphrase: Option<SecretText>,
    },
    Verify {
        image: ImageRef,
    },
    Restore {
        image: ImageRef,
        target: DiskRef,
        passphrase: Option<SecretText>,
    },
}

/// Passphrase, die nie in Logs auftaucht und nach Gebrauch überschrieben wird.
#[derive(Deserialize)]
#[serde(from = "String")]
pub struct SecretText(SecretString);

impl From<String> for SecretText {
    fn from(text: String) -> Self {
        Self(SecretString::from(text))
    }
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum StepKind {
    Save,
    Check,
    Table,
    Write,
}

#[derive(Debug, Clone, Serialize)]
pub struct Step {
    kind: StepKind,
    name: String,
    bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Event {
    Plan { steps: Vec<Step> },
    Progress { step: usize, done: u64, total: u64 },
    Finished,
    Failed { error: Error },
}

/// Gefundenes Backup für die Auswahl im Frontend.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageInfo {
    #[serde(flatten)]
    location: ImageRef,
    disk_path: String,
    created_at_unix: u64,
    source_model: String,
    source_bytes: u64,
    data_bytes: u64,
    stored_bytes: u64,
    partitions: Vec<String>,
    encrypted: bool,
}

/// Es läuft immer nur ein Vorgang, und nur er hat etwas eingehängt.
#[derive(Default)]
pub struct Engine {
    access: Mutex<()>,
    running: AtomicBool,
    cancelled: AtomicBool,
}

impl Engine {
    pub fn is_running(&self) -> bool {
        self.running.load(Ordering::SeqCst)
    }

    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::SeqCst);
    }

    fn lock(&self) -> MutexGuard<'_, ()> {
        self.access.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Sucht auf allen lesbaren Partitionen nach Backups.
    pub fn list_images(&self) -> Result<Vec<ImageInfo>> {
        if !scanner::is_live() {
            return Err(ErrorCode::NotLive.into());
        }
        let _access = self.lock();
        let mut found = Vec::new();
        for disk in disks()? {
            if disk.lock == Some(LockReason::BootMedium) || disk.in_use {
                continue;
            }
            for partition in &disk.partitions {
                // Andere Dateisysteme und Fehler beim Einhängen sind hier normal.
                if let Ok(mounted) = Mounted::read_only(partition) {
                    found.extend(images_on(&mounted, &disk, partition));
                }
            }
        }
        found.sort_by_key(|i| std::cmp::Reverse(i.created_at_unix));
        Ok(found)
    }

    /// Führt einen Vorgang aus und kehrt erst danach zurück.
    pub fn run(&self, request: Request, emit: &dyn Fn(Event)) {
        if self.running.swap(true, Ordering::SeqCst) {
            return emit(Event::Failed {
                error: ErrorCode::InUse.into(),
            });
        }
        self.cancelled.store(false, Ordering::SeqCst);
        // Ein Programmfehler soll als Fehler ankommen und nicht als Vorgang, der nie endet.
        let result = panic::catch_unwind(AssertUnwindSafe(|| {
            let _access = self.lock();
            if scanner::is_live() {
                Job::new(&self.cancelled, emit).run(request)
            } else {
                Err(ErrorCode::NotLive.into())
            }
        }))
        .unwrap_or_else(|_| Err(Error::new(ErrorCode::Io, "panic")));
        self.running.store(false, Ordering::SeqCst);
        emit(match result {
            Ok(()) => Event::Finished,
            Err(error) => Event::Failed { error },
        });
    }
}

fn disks() -> Result<Vec<Disk>> {
    scanner::live_disks().map_err(|e| Error::new(ErrorCode::ToolFailed, e.to_string()))
}

fn images_on(mounted: &Mounted, disk: &Disk, partition: &Partition) -> Vec<ImageInfo> {
    let Ok(folders) = fs::read_dir(mounted.path().join(BACKUP_DIR)) else {
        return Vec::new();
    };
    folders
        .flatten()
        .filter_map(|entry| {
            let folder = entry.file_name().into_string().ok()?;
            let manifest = Manifest::load(&entry.path()).ok()?;
            Some(ImageInfo {
                location: ImageRef {
                    partition: PartitionRef {
                        path: partition.path.clone(),
                        uuid: partition.uuid.clone(),
                    },
                    folder,
                },
                disk_path: disk.path.clone(),
                created_at_unix: manifest.created_at_unix,
                data_bytes: manifest.images.iter().map(|i| i.data_bytes).sum(),
                stored_bytes: manifest.stored_bytes(),
                partitions: manifest.images.iter().map(image_name).collect(),
                source_model: manifest.source.model,
                source_bytes: manifest.source.size_bytes,
                encrypted: manifest.encrypted,
            })
        })
        .collect()
}

fn image_name(image: &PartitionImage) -> String {
    let fallback = || match (image.number, &image.filesystem) {
        (0, _) => "Disk".to_owned(),
        (number, Some(filesystem)) => format!("{number} ({filesystem})"),
        (number, None) => number.to_string(),
    };
    image.label.clone().unwrap_or_else(fallback)
}

fn find_disk<'a>(disks: &'a [Disk], wanted: &DiskRef) -> Result<&'a Disk> {
    disks
        .iter()
        .find(|d| {
            d.path == wanted.path
                && d.model == wanted.model
                && d.serial == wanted.serial
                && d.size_bytes == wanted.size_bytes
        })
        .ok_or_else(|| Error::new(ErrorCode::DiskChanged, &wanted.path))
}

fn find_partition<'a>(
    disks: &'a [Disk],
    wanted: &PartitionRef,
) -> Result<(&'a Disk, &'a Partition)> {
    disks
        .iter()
        .flat_map(|d| d.partitions.iter().map(move |p| (d, p)))
        .find(|(_, p)| p.path == wanted.path && p.uuid == wanted.uuid)
        .ok_or_else(|| Error::new(ErrorCode::DiskChanged, &wanted.path))
}

/// Prüft, ob ein Laufwerk überschrieben werden darf.
fn check_restore_target(target: &Disk, image_disk: &str, needed_bytes: u64) -> Result<()> {
    let code = if target.lock.is_some() {
        ErrorCode::Locked
    } else if target.path == image_disk {
        ErrorCode::SameDisk
    } else if target.in_use {
        ErrorCode::InUse
    } else if target.size_bytes < needed_bytes {
        ErrorCode::TooSmall
    } else {
        return Ok(());
    };
    Err(Error::new(code, &target.path))
}

fn check_backup_target(source: &Disk, target_disk: &Disk) -> Result<()> {
    if source.lock == Some(LockReason::BootMedium) {
        return Err(Error::new(ErrorCode::Locked, &source.path));
    }
    if source.in_use {
        return Err(Error::new(ErrorCode::InUse, &source.path));
    }
    if target_disk.lock.is_some() {
        return Err(Error::new(ErrorCode::Locked, &target_disk.path));
    }
    if target_disk.path == source.path {
        return Err(Error::new(ErrorCode::SameDisk, &target_disk.path));
    }
    Ok(())
}

/// Was von einem Laufwerk gesichert wird.
struct Item {
    number: u32,
    path: String,
    label: Option<String>,
    filesystem: Option<String>,
    size_bytes: u64,
    data_bytes: u64,
    program: Option<&'static str>,
}

struct Job<'a> {
    cancelled: &'a AtomicBool,
    emit: &'a dyn Fn(Event),
    /// Laufwerke, ohne die es nicht weitergeht.
    devices: Vec<String>,
    last_event: Instant,
}

impl<'a> Job<'a> {
    fn new(cancelled: &'a AtomicBool, emit: &'a dyn Fn(Event)) -> Self {
        Self {
            cancelled,
            emit,
            devices: Vec::new(),
            last_event: Instant::now(),
        }
    }

    fn run(&mut self, request: Request) -> Result<()> {
        let result = match request {
            Request::Backup {
                source,
                target,
                level,
                verify,
                passphrase,
            } => self.backup(&source, &target, level, verify, passphrase.map(|p| p.0)),
            Request::Verify { image } => self.verify(&image),
            Request::Restore {
                image,
                target,
                passphrase,
            } => self.restore(&image, &target, passphrase.map(|p| p.0)),
        };
        // Ein abgezogenes Laufwerk äußert sich in vielerlei Folgefehlern.
        result.map_err(|error| {
            if error.code == ErrorCode::Cancelled {
                return error;
            }
            match self.devices.iter().find(|d| !tools::is_present(d)) {
                Some(device) => Error::new(ErrorCode::DeviceLost, device),
                None => error,
            }
        })
    }

    fn check_cancelled(&self) -> Result<()> {
        if self.cancelled.load(Ordering::SeqCst) {
            Err(ErrorCode::Cancelled.into())
        } else {
            Ok(())
        }
    }

    fn progress(&mut self, step: usize, done: u64, total: u64) {
        if done >= total || self.last_event.elapsed() >= EVENT_INTERVAL {
            self.last_event = Instant::now();
            (self.emit)(Event::Progress {
                step,
                done: done.min(total),
                total,
            });
        }
    }

    /// Kopiert bis zum Ende von `from` und meldet dabei den Fortschritt.
    fn copy(
        &mut self,
        from: &mut dyn Read,
        to: &mut dyn Write,
        step: usize,
        already: u64,
        total: u64,
    ) -> Result<u64> {
        let mut buf = vec![0; CHUNK];
        let mut copied = 0;
        loop {
            self.check_cancelled()?;
            let n = from.read(&mut buf)?;
            if n == 0 {
                return Ok(copied);
            }
            to.write_all(&buf[..n])?;
            copied += n as u64;
            self.progress(step, already + copied, total);
        }
    }

    // ---- Backup ----------------------------------------------------------

    fn backup(
        &mut self,
        source: &DiskRef,
        target: &PartitionRef,
        level: i32,
        verify: bool,
        passphrase: Option<SecretString>,
    ) -> Result<()> {
        let disks = disks()?;
        let source = find_disk(&disks, source)?;
        let (target_disk, target) = find_partition(&disks, target)?;
        check_backup_target(source, target_disk)?;
        self.devices = vec![source.path.clone(), target_disk.path.clone()];

        let items = self.survey(source)?;
        let data_bytes = items.iter().map(|i| i.data_bytes).sum::<u64>();
        let mut steps: Vec<Step> = items
            .iter()
            .map(|item| Step {
                kind: StepKind::Save,
                name: item_name(item),
                bytes: item.data_bytes,
            })
            .collect();
        if verify {
            steps.push(Step {
                kind: StepKind::Check,
                name: String::new(),
                // Die Größe des Images steht erst nach dem Schreiben fest.
                bytes: data_bytes / 2,
            });
        }
        (self.emit)(Event::Plan { steps });

        let created = SystemTime::now()
            .duration_since(SystemTime::UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        let mounted = Mounted::writable(target)?;
        let root = mounted.path().join(BACKUP_DIR);
        fs::create_dir_all(&root)?;
        let dir = root.join(folder_name(&source.model, created));
        fs::create_dir(&dir)?;

        let level = level.clamp(1, 19);
        let result = self
            .write_backup(&dir, source, items, created, level, passphrase.as_ref())
            .and_then(|manifest| {
                if verify {
                    let step = manifest.images.len();
                    self.check_files(&dir, &manifest, step)?;
                }
                self.check_cancelled()?;
                manifest.save(&dir)
            });
        if let Err(error) = result {
            // Der Ordner ist neu und gehört nur zu diesem Vorgang.
            if let Err(err) = fs::remove_dir_all(&dir) {
                eprintln!("Unvollständiges Backup bleibt liegen: {err}");
            }
            return Err(error);
        }
        mounted.close()
    }

    /// Stellt fest, was zu sichern ist und wie viel. Schreibt noch nichts.
    fn survey(&self, disk: &Disk) -> Result<Vec<Item>> {
        let mut items = Vec::new();
        if disk.partitions.is_empty() {
            let filesystem = scanner::filesystem_of(&disk.path);
            items.push(self.survey_item(0, &disk.path, None, filesystem, disk.size_bytes)?);
            return Ok(items);
        }
        for p in &disk.partitions {
            // Erweiterte Partitionen sind nur Behälter und stehen in der Tabelle.
            if p.size_bytes <= 1024 {
                continue;
            }
            let number = tools::partition_number(&p.path)
                .ok_or_else(|| Error::new(ErrorCode::DeviceLost, &p.path))?;
            items.push(self.survey_item(
                number,
                &p.path,
                p.label.clone(),
                p.filesystem.clone(),
                p.size_bytes,
            )?);
        }
        Ok(items)
    }

    fn survey_item(
        &self,
        number: u32,
        path: &str,
        label: Option<String>,
        filesystem: Option<String>,
        size_bytes: u64,
    ) -> Result<Item> {
        self.check_cancelled()?;
        let mut item = Item {
            number,
            path: path.to_owned(),
            label,
            program: filesystem.as_deref().and_then(tools::partclone_for),
            data_bytes: size_bytes,
            filesystem,
            size_bytes,
        };
        if let Some(program) = item.program {
            // Der Kopf kommt erst, wenn partclone das Dateisystem geprüft hat.
            // Beschädigte fallen so auf, bevor etwas geschrieben ist.
            let (partclone, mut stdout) = Partclone::save(program, path)?;
            let mut header = [0; tools::PARTCLONE_HEADER];
            if stdout.read_exact(&mut header).is_err() {
                partclone.finish()?;
                return Err(Error::new(ErrorCode::ToolFailed, program));
            }
            item.data_bytes = tools::used_bytes(&header).unwrap_or(size_bytes);
        } else if item.filesystem.as_deref() == Some("swap") {
            item.data_bytes = SWAP_HEADER.min(size_bytes);
        }
        Ok(item)
    }

    fn write_backup(
        &mut self,
        dir: &Path,
        source: &Disk,
        items: Vec<Item>,
        created_at_unix: u64,
        level: i32,
        passphrase: Option<&SecretString>,
    ) -> Result<Manifest> {
        let sector_size = tools::sector_size(&source.path)?;
        let store = |name: &str, data: &[u8]| -> Result<StoredFile> {
            let mut writer = ImageWriter::create(dir, name, level, passphrase)?;
            writer.write_all(data)?;
            writer.finish()
        };
        let mut partition_table = None;
        let mut boot_area = None;
        if !source.partitions.is_empty() {
            let dump = tools::dump_partition_table(&source.path)?;
            partition_table = Some(store("partition-table.sfdisk", dump.as_bytes())?);
            let area = read_boot_area(&source.path, &dump, sector_size)?;
            boot_area = Some(store("boot-area.bin", &area)?);
        }

        let mut images = Vec::new();
        for (step, item) in items.into_iter().enumerate() {
            let mut writer = ImageWriter::create(
                dir,
                &format!("partition-{}.img", item.number),
                level,
                passphrase,
            )?;
            let total = item.data_bytes;
            let content = if let Some(program) = item.program {
                let (partclone, mut stdout) = Partclone::save(program, &item.path)?;
                self.copy(&mut stdout, &mut writer, step, 0, total)?;
                partclone.finish()?;
                Content::Partclone
            } else {
                let mut device = File::open(&item.path)?.take(total);
                let copied = self.copy(&mut device, &mut writer, step, 0, total)?;
                if copied != total {
                    return Err(Error::new(ErrorCode::DeviceLost, &item.path));
                }
                Content::Raw
            };
            let stored = writer.finish()?;
            self.progress(step, total, total);
            images.push(PartitionImage {
                number: item.number,
                label: item.label,
                filesystem: item.filesystem,
                size_bytes: item.size_bytes,
                content,
                data_bytes: total,
                stored,
            });
        }
        Ok(Manifest {
            format_version: MANIFEST_FORMAT_VERSION,
            tool_version: env!("CARGO_PKG_VERSION").to_owned(),
            created_at_unix,
            encrypted: passphrase.is_some(),
            source: SourceDisk {
                model: source.model.clone(),
                serial: source.serial.clone(),
                size_bytes: source.size_bytes,
                sector_size,
            },
            partition_table,
            boot_area,
            images,
        })
    }

    // ---- Prüfung ---------------------------------------------------------

    fn verify(&mut self, image: &ImageRef) -> Result<()> {
        let (_mounted, dir, _) = self.open(image)?;
        let manifest = Manifest::load(&dir)?;
        (self.emit)(Event::Plan {
            steps: vec![check_step(&manifest)],
        });
        self.check_files(&dir, &manifest, 0)
    }

    /// Hängt die Partition mit dem Backup zum Lesen ein.
    fn open(&mut self, image: &ImageRef) -> Result<(Mounted, PathBuf, String)> {
        let plain = !image.folder.is_empty()
            && !image.folder.starts_with('.')
            && !image.folder.contains('/');
        if !plain {
            return Err(Error::new(ErrorCode::ImageCorrupt, &image.folder));
        }
        let disks = disks()?;
        let (disk, partition) = find_partition(&disks, &image.partition)?;
        self.devices.push(disk.path.clone());
        let mounted = Mounted::read_only(partition)?;
        let dir = mounted.path().join(BACKUP_DIR).join(&image.folder);
        Ok((mounted, dir, disk.path.clone()))
    }

    /// Liest jede Datei des Backups und vergleicht Größe und Prüfsumme.
    fn check_files(&mut self, dir: &Path, manifest: &Manifest, step: usize) -> Result<()> {
        tools::drop_caches()?;
        let total = manifest.stored_bytes();
        let mut done = 0;
        for stored in manifest.files() {
            let mut file = File::open(dir.join(&stored.file))?;
            let mut hasher = HashOnly(Sha256::new());
            let read = self.copy(&mut file, &mut hasher, step, done, total)?;
            if read != stored.stored_bytes || stream::hex(&hasher.0.finalize()) != stored.sha256 {
                return Err(Error::new(ErrorCode::ImageCorrupt, &stored.file));
            }
            done += read;
        }
        self.progress(step, total, total);
        Ok(())
    }

    // ---- Restore ---------------------------------------------------------

    fn restore(
        &mut self,
        image: &ImageRef,
        target: &DiskRef,
        passphrase: Option<SecretString>,
    ) -> Result<()> {
        let (_mounted, dir, image_disk) = self.open(image)?;
        let manifest = Manifest::load(&dir)?;
        let passphrase = passphrase.filter(|_| manifest.encrypted);
        if manifest.encrypted && passphrase.is_none() {
            return Err(ErrorCode::WrongPassphrase.into());
        }
        let passphrase = passphrase.as_ref();
        self.devices.push(target.path.clone());
        writable_disk(target, &image_disk, &manifest)?;

        // Tabelle und Bootbereich entschlüsseln: Eine falsche Passphrase fällt auf,
        // bevor etwas überschrieben ist.
        let load = |stored: &StoredFile| -> Result<Vec<u8>> {
            let mut data = Vec::new();
            stream::open_image(&dir, stored, passphrase)?
                .take(16 * CHUNK as u64)
                .read_to_end(&mut data)?;
            Ok(data)
        };
        let table = match &manifest.partition_table {
            Some(stored) => Some(
                String::from_utf8(load(stored)?)
                    .map_err(|_| Error::new(ErrorCode::ImageCorrupt, &stored.file))?,
            ),
            None => {
                stream::open_image(&dir, &manifest.images[0].stored, passphrase)?;
                None
            }
        };
        let boot_area = manifest.boot_area.as_ref().map(load).transpose()?;

        let mut steps = vec![check_step(&manifest)];
        steps.push(Step {
            kind: StepKind::Table,
            name: String::new(),
            bytes: 1,
        });
        steps.extend(manifest.images.iter().map(|i| Step {
            kind: StepKind::Write,
            name: image_name(i),
            bytes: i.data_bytes,
        }));
        (self.emit)(Event::Plan { steps });

        // Ein beschädigtes Backup darf kein Laufwerk zerstören.
        self.check_files(&dir, &manifest, 0)?;
        self.check_cancelled()?;

        // Das Prüfen kann Stunden dauern, deshalb direkt vor dem Schreiben noch einmal.
        let disk = writable_disk(target, &image_disk, &manifest)?;
        // Der Kernel lehnt das ab, solange irgendetwas auf dem Laufwerk in Gebrauch ist.
        OpenOptions::new()
            .read(true)
            .write(true)
            .custom_flags(O_EXCL)
            .open(&disk)
            .map_err(|e| Error::new(ErrorCode::InUse, format!("{disk}: {e}")))?;

        match &table {
            Some(table) => {
                tools::write_partition_table(&disk, &tools::portable_table(table))?;
                for image in &manifest.images {
                    let path = tools::partition_path(&disk, image.number);
                    tools::wait_for_partition(&path, image.size_bytes)?;
                }
                if let Some(area) = &boot_area {
                    write_boot_area(&disk, area, tools::is_dos_table(table))?;
                }
            }
            None => wipe(&disk)?,
        }
        self.progress(1, 1, 1);

        for (index, image) in manifest.images.iter().enumerate() {
            let device = match image.number {
                0 => disk.clone(),
                number => tools::partition_path(&disk, number),
            };
            let mut data = stream::open_image(&dir, &image.stored, passphrase)?;
            self.write_partition(&mut data, &device, image, index + 2)?;
        }
        tools::settle();
        Ok(())
    }

    fn write_partition(
        &mut self,
        data: &mut dyn Read,
        device: &str,
        image: &PartitionImage,
        step: usize,
    ) -> Result<()> {
        let total = image.data_bytes;
        match image.content {
            Content::Partclone => {
                let (partclone, mut stdin) = Partclone::restore(device)?;
                let copied = self.copy(data, &mut stdin, step, 0, total);
                drop(stdin);
                match copied {
                    Ok(_) => partclone.finish()?,
                    Err(error) if error.code == ErrorCode::Cancelled => return Err(error),
                    // Beendet sich partclone vorzeitig, ist seine Meldung die Ursache.
                    Err(error) if error.detail.contains("Broken pipe") => {
                        partclone.finish()?;
                        return Err(error);
                    }
                    Err(error) => return Err(error),
                }
            }
            Content::Raw => {
                let mut file = OpenOptions::new().write(true).open(device)?;
                let copied = self.copy(&mut data.take(total), &mut file, step, 0, total)?;
                file.sync_all()?;
                if copied != total {
                    return Err(Error::new(ErrorCode::ImageCorrupt, &image.stored.file));
                }
            }
        }
        self.progress(step, total, total);
        Ok(())
    }
}

struct HashOnly(Sha256);

impl Write for HashOnly {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        self.0.update(buf);
        Ok(buf.len())
    }

    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

fn check_step(manifest: &Manifest) -> Step {
    Step {
        kind: StepKind::Check,
        name: String::new(),
        bytes: manifest.stored_bytes(),
    }
}

/// Liest die Laufwerke neu ein und gibt den Pfad des Ziels nur zurück, wenn es
/// noch dasselbe ist und überschrieben werden darf.
fn writable_disk(target: &DiskRef, image_disk: &str, manifest: &Manifest) -> Result<String> {
    let disks = disks()?;
    let disk = find_disk(&disks, target)?;
    check_restore_target(disk, image_disk, manifest.source.size_bytes)?;
    let mut devices = disk.partitions.iter().map(|p| &p.path).chain([&disk.path]);
    if let Some(held) = devices.find(|d| tools::has_holders(d)) {
        return Err(Error::new(ErrorCode::InUse, held));
    }
    if tools::sector_size(&disk.path)? != manifest.source.sector_size {
        return Err(Error::new(ErrorCode::SectorSize, &disk.path));
    }
    Ok(disk.path.clone())
}

/// Bei MBR-Laufwerken alles vor der ersten Partition, bei GPT nur den Bootcode:
/// Direkt dahinter liegt dort schon die Partitionstabelle.
fn read_boot_area(disk: &str, dump: &str, sector_size: u64) -> Result<Vec<u8>> {
    let length = if tools::is_dos_table(dump) {
        tools::first_partition_start(dump)
            .map_or(FIRST_SECTOR as u64, |s| s.saturating_mul(sector_size))
            .clamp(FIRST_SECTOR as u64, MAX_BOOT_AREA)
    } else {
        BOOT_CODE as u64
    };
    let mut area = vec![0; length as usize];
    File::open(disk)?.read_exact(&mut area)?;
    Ok(area)
}

fn write_boot_area(disk: &str, area: &[u8], dos: bool) -> Result<()> {
    let device = OpenOptions::new().write(true).open(disk)?;
    if let Some(code) = area.get(..BOOT_CODE) {
        device.write_all_at(code, 0)?;
    }
    // Den Rest des ersten Sektors hat sfdisk geschrieben.
    if let (true, Some(gap)) = (dos, area.get(FIRST_SECTOR..)) {
        device.write_all_at(gap, FIRST_SECTOR as u64)?;
    }
    device.sync_all()?;
    Ok(())
}

/// Entfernt eine alte Partitionstabelle, bevor ein Image ohne Tabelle kommt.
fn wipe(disk: &str) -> Result<()> {
    let output = Command::new("wipefs")
        .args(["--all", disk])
        .env("LC_ALL", "C")
        .output()?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(Error::new(ErrorCode::ToolFailed, stderr.trim()));
    }
    tools::settle();
    Ok(())
}

fn item_name(item: &Item) -> String {
    match (&item.label, &item.filesystem) {
        (Some(label), _) => label.clone(),
        (None, Some(filesystem)) => format!("{} ({filesystem})", item.path),
        (None, None) => item.path.clone(),
    }
}

/// Zum Beispiel `Samsung-SSD-990-PRO-1TB_2026-12-24_18-30-05` (UTC).
fn folder_name(model: &str, unix: u64) -> String {
    let words: Vec<&str> = model
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|w| !w.is_empty())
        .collect();
    let mut model = words.join("-");
    model.truncate(48);
    if model.is_empty() {
        model.push_str("Disk");
    }
    let t = time::OffsetDateTime::from_unix_timestamp(unix as i64)
        .unwrap_or(time::OffsetDateTime::UNIX_EPOCH);
    format!(
        "{model}_{:04}-{:02}-{:02}_{:02}-{:02}-{:02}",
        t.year(),
        u8::from(t.month()),
        t.day(),
        t.hour(),
        t.minute(),
        t.second()
    )
}

#[cfg(test)]
mod tests;
