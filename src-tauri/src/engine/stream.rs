//! Der Weg der Daten: komprimieren, verschlüsseln, Prüfsumme, Datei. Und zurück.

use std::{
    fs::{self, File},
    io::{self, Read, Write},
    iter,
    path::Path,
    sync::mpsc::{self, SyncSender},
    thread::{self, JoinHandle},
};

use age::secrecy::SecretString;
use sha2::{Digest, Sha256};

use super::{
    error::{Error, ErrorCode, Result},
    manifest::StoredFile,
};

pub const CHUNK: usize = 1024 * 1024;
/// Nach so vielen Bytes wird das Schreiben auf den Datenträger angestoßen. Sonst sammelt
/// der Kernel Gigabytes im Arbeitsspeicher, und der Fortschritt wäre geschönt.
const SYNC_EVERY: u64 = 32 * 1024 * 1024;
/// So viele Anstöße dürfen warten. Erst dann bremst ein langsamer Datenträger das Lesen.
const SYNC_BACKLOG: usize = 6;
/// 2^17 braucht 128 MB Arbeitsspeicher, das geht auch auf kleinen Rechnern.
const SCRYPT_WORK_FACTOR: u8 = 17;

/// Bringt Geschriebenes im Hintergrund auf den Datenträger. Lesen und Komprimieren
/// laufen dabei weiter.
struct Syncer {
    requests: SyncSender<()>,
    worker: JoinHandle<io::Result<()>>,
}

impl Syncer {
    fn start(file: &File) -> io::Result<Self> {
        let file = file.try_clone()?;
        let (requests, pending) = mpsc::sync_channel(SYNC_BACKLOG);
        let worker = thread::spawn(move || {
            while pending.recv().is_ok() {
                file.sync_data()?;
            }
            Ok(())
        });
        Ok(Self { requests, worker })
    }

    /// Wartet auf das Ende und liefert den Fehler, falls das Schreiben misslang.
    fn finish(self) -> io::Result<()> {
        drop(self.requests);
        self.worker
            .join()
            .unwrap_or_else(|_| Err(io::Error::other("Schreiben im Hintergrund abgebrochen")))
    }
}

/// Schreibt eine Datei, berechnet dabei ihre Prüfsumme und zählt mit.
pub struct FileSink {
    file: File,
    syncer: Option<Syncer>,
    hasher: Sha256,
    written: u64,
    unsynced: u64,
}

impl Write for FileSink {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        let n = self.file.write(buf)?;
        self.hasher.update(&buf[..n]);
        self.written += n as u64;
        self.unsynced += n as u64;
        if self.unsynced >= SYNC_EVERY {
            self.unsynced = 0;
            let failed = self
                .syncer
                .as_ref()
                .is_some_and(|s| s.requests.send(()).is_err());
            if let (true, Some(syncer)) = (failed, self.syncer.take()) {
                syncer.finish()?;
            }
        }
        Ok(n)
    }

    fn flush(&mut self) -> io::Result<()> {
        self.file.flush()
    }
}

enum Encrypted {
    No(FileSink),
    Yes(Box<age::stream::StreamWriter<FileSink>>),
}

impl Write for Encrypted {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        match self {
            Self::No(w) => w.write(buf),
            Self::Yes(w) => w.write(buf),
        }
    }

    fn flush(&mut self) -> io::Result<()> {
        match self {
            Self::No(w) => w.flush(),
            Self::Yes(w) => w.flush(),
        }
    }
}

/// Eine Datei des Backups, die gerade entsteht.
pub struct ImageWriter {
    name: String,
    encoder: zstd::stream::write::Encoder<'static, Encrypted>,
}

impl ImageWriter {
    /// `name` ohne Endung. `.zst` und `.age` kommen je nach Inhalt dazu.
    pub fn create(
        dir: &Path,
        name: &str,
        level: i32,
        passphrase: Option<&SecretString>,
    ) -> Result<Self> {
        let suffix = if passphrase.is_some() { ".age" } else { "" };
        let name = format!("{name}.zst{suffix}");
        let file = File::create_new(dir.join(&name))?;
        let sink = FileSink {
            syncer: Some(Syncer::start(&file)?),
            file,
            hasher: Sha256::new(),
            written: 0,
            unsynced: 0,
        };
        let sink = match passphrase {
            None => Encrypted::No(sink),
            Some(passphrase) => {
                let mut recipient = age::scrypt::Recipient::new(passphrase.clone());
                recipient.set_work_factor(SCRYPT_WORK_FACTOR);
                let encryptor =
                    age::Encryptor::with_recipients(iter::once(&recipient as &dyn age::Recipient))
                        .map_err(|e| Error::new(ErrorCode::Io, e.to_string()))?;
                Encrypted::Yes(Box::new(encryptor.wrap_output(sink)?))
            }
        };
        let mut encoder = zstd::stream::write::Encoder::new(sink, level)?;
        encoder.include_checksum(true)?;
        encoder.multithread(compression_threads())?;
        Ok(Self { name, encoder })
    }

    pub fn finish(self) -> Result<StoredFile> {
        let mut sink = match self.encoder.finish()? {
            Encrypted::No(sink) => sink,
            Encrypted::Yes(writer) => writer.finish()?,
        };
        if let Some(syncer) = sink.syncer.take() {
            syncer.finish()?;
        }
        sink.file.sync_all()?;
        Ok(StoredFile {
            file: self.name,
            stored_bytes: sink.written,
            sha256: hex(&sink.hasher.finalize()),
        })
    }
}

impl Write for ImageWriter {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        self.encoder.write(buf)
    }

    fn flush(&mut self) -> io::Result<()> {
        self.encoder.flush()
    }
}

/// Hohe Stufen brauchen je Thread mehrere Hundert Megabyte, und das Live-System
/// liegt selbst schon im Arbeitsspeicher.
fn compression_threads() -> u32 {
    let cores = thread::available_parallelism().map_or(1, |n| n.get() as u64);
    let available = fs::read_to_string("/proc/meminfo")
        .ok()
        .and_then(|info| {
            let line = info.lines().find_map(|l| l.strip_prefix("MemAvailable:"))?;
            line.trim().strip_suffix(" kB")?.trim().parse::<u64>().ok()
        })
        .unwrap_or(0);
    cores.min(available / (512 * 1024)).clamp(1, 64) as u32
}

/// Öffnet eine Datei des Backups und liefert den ursprünglichen Inhalt.
pub fn open_image(
    dir: &Path,
    stored: &StoredFile,
    passphrase: Option<&SecretString>,
) -> Result<Box<dyn Read>> {
    let file = File::open(dir.join(&stored.file))?;
    let Some(passphrase) = passphrase else {
        return Ok(Box::new(zstd::stream::read::Decoder::new(file)?));
    };
    let mut identity = age::scrypt::Identity::new(passphrase.clone());
    identity.set_max_work_factor(SCRYPT_WORK_FACTOR);
    let reader = age::Decryptor::new_buffered(io::BufReader::new(file))
        .and_then(|d| d.decrypt(iter::once(&identity as &dyn age::Identity)))
        .map_err(|err| match err {
            age::DecryptError::Io(err) => err.into(),
            age::DecryptError::DecryptionFailed
            | age::DecryptError::KeyDecryptionFailed
            | age::DecryptError::NoMatchingKeys => ErrorCode::WrongPassphrase.into(),
            other => Error::new(ErrorCode::ImageCorrupt, other.to_string()),
        })?;
    Ok(Box::new(zstd::stream::read::Decoder::new(reader)?))
}

pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}
