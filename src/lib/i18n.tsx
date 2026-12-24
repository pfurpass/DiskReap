import { type ReactNode, createContext, useContext, useEffect, useMemo, useState } from "react";
import { createFormat } from "./format";

export type Lang = "de" | "en";

const de = {
  nav: { label: "Hauptnavigation", dashboard: "Dashboard", backup: "Backup", restore: "Restore", logs: "Logs" },
  language: "Sprache",
  powerOff: "Ausschalten",
  status: {
    searching: "Suche Laufwerke",
    mock: "Live Mode / Mock",
    ready: "System Ready",
    live: "Gestartet vom Live-Stick",
    system: "Echte Laufwerke dieses Systems",
  },
  mockReason: {
    forced: "Beispieldaten per DISKREAP_MOCK=1 aktiviert",
    no_partitions: "Keine partitionierten Laufwerke gefunden (typisch für WSL)",
    scan_failed: "Laufwerke konnten nicht gelesen werden",
    demo: "Demo im Browser mit Beispieldaten",
  },
  kind: { nvme: "NVMe SSD", ssd: "SSD", hdd: "Festplatte", usb: "USB" },
  unknownDrive: "Unbekanntes Laufwerk",
  slowUsb: "Langsam verbunden (USB 2), anderen Anschluss oder Kabel probieren",
  unknown: "unbekannt",
  free: "Frei",
  noPartitions: "Keine Partitionen",
  table: {
    name: "Name",
    type: "Typ",
    device: "Gerät",
    mount: "Mount",
    usage: "Belegt / Größe",
  },
  lock: {
    boot_medium: "Von diesem Stick läuft DiskReap. Er kann nicht überschrieben werden.",
    boot_medium_unknown: "Der Live-Stick wurde nicht erkannt. Zur Sicherheit ist alles gesperrt.",
    read_only: "Das Laufwerk ist schreibgeschützt.",
  },
  blocked: {
    boot: "Boot-Medium",
    locked: "Gesperrt",
    isSource: "Ist die Quelle",
    inUse: "Wird gerade verwendet",
    tooSmall: "Zu klein für das Image",
    holdsImage: "Hier liegt das Image",
    noTarget: "Keine passende Partition",
  },
  dashboard: {
    title: "Laufwerke",
    found: (n: number) => `${n} erkannt,`,
    total: "gesamt",
    searching: "Laufwerke werden gesucht",
    refresh: "Neu einlesen",
    details: "Details",
    backup: "Sichern",
    temperature: "Temperatur",
    health: "Laufwerkszustand",
    smartUnknown: "SMART unbekannt",
    smartHint: "Die SMART-Abfrage ist geplant.",
    emptyTitle: "Keine Laufwerke gefunden",
    emptyHint: "Schließe ein Laufwerk an, es erscheint dann von selbst.",
    scanError: "Laufwerke konnten nicht eingelesen werden:",
  },
  job: {
    canLeave: "Du kannst die Ansicht wechseln, der Vorgang läuft weiter.",
    ended: "Vorgang beendet",
    running: "Läuft",
    done: "Simulation abgeschlossen",
    cancelled: "Abgebrochen",
    failed: "Fehlgeschlagen",
    realDone: "Fertig",
    preparing: "Laufwerke prüfen",
    cancelling: "Wird abgebrochen",
    restoreIncomplete: "Das Ziel-Laufwerk ist unvollständig beschrieben. Starte den Restore noch einmal.",
    simulation: "Simulation",
    simulationHint: "Es werden keine Laufwerke gelesen oder beschrieben.",
    cancel: "Abbrechen",
    close: "Schließen",
    throughput: "Durchsatz",
    eta: "Restzeit (ETA)",
    processed: "Verarbeitet",
    of: "von",
  },
  backup: {
    title: "Backup",
    description: "Ein ganzes Laufwerk als komprimiertes Image sichern",
    source: "Quelle",
    sourceHint: "Was soll gesichert werden?",
    target: "Ziel",
    targetHint: "Wohin mit dem Image?",
    options: "Optionen",
    encrypted: "verschlüsselt",
    compression: "zstd-Kompression",
    level: "Stufe",
    faster: "Schneller",
    smaller: "Kleiner",
    verify: "SHA-256 prüfen",
    verifyHint: "Liest das Image nach dem Schreiben erneut",
    encrypt: "Verschlüsseln",
    encryptHint: "Ohne Passphrase ist kein Restore möglich",
    passphrase: "Passphrase",
    passphraseHint: (n: number) => `Mindestens ${n} Zeichen`,
    repeat: "Passphrase wiederholen",
    mismatch: "Die Eingaben sind verschieden",
    targetNote: (name: string) => `auf Partition ${name}`,
    targetHelp: "Das Image kommt in den Ordner DiskReap, vorhandene Dateien bleiben. Das Ziel braucht eine Partition mit ext4, xfs, btrfs, f2fs, NTFS oder exFAT.",
    startReal: "Backup starten",
    amount: "Zu sichern",
    back: "Zurück",
    next: "Weiter",
    start: "Backup simulieren",
    jobTitle: (from: string, to: string) => `${from} auf ${to}`,
    stepSave: (name: string) => `${name} sichern`,
  },
  restore: {
    title: "Restore",
    description: "Ein Image prüfen und auf ein Laufwerk zurückschreiben",
    samples: "Beispiel-Images",
    verify: "Prüfung simulieren",
    image: "Image",
    encrypted: "Verschlüsselt",
    target: "Ziel-Laufwerk",
    chooseTarget: "Wähle ein Ziel-Laufwerk.",
    confirm: (model: string) => `Alle Daten überschreiben auf ${model}`,
    start: "Restore simulieren",
    startReal: "Restore starten",
    verifyReal: "Image prüfen",
    searching: "Suche Backups",
    none: "Kein Backup gefunden. Schließe das Laufwerk an, auf dem es liegt.",
    listError: "Backups konnten nicht gesucht werden:",
    on: (path: string) => `auf ${path}`,
    stepTable: "Partitionstabelle schreiben",
    verifyTitle: (name: string) => `Prüfung: ${name}`,
    readManifest: "Manifest lesen",
    hash: "SHA-256 berechnen",
    stepWrite: (name: string) => `${name} zurückschreiben`,
    sampleNames: { workstation: "Workstation komplett", kernel: "Vor dem Kernel-Update", laptop: "Laptop" },
  },
  engineError: {
    cancelled: "Abgebrochen",
    not_live: "Echte Vorgänge gibt es nur auf dem Live-Stick.",
    disk_changed: "Das gewählte Laufwerk ist nicht mehr da oder ein anderes. Wähle es neu aus.",
    device_lost: "Ein Laufwerk wurde während des Vorgangs getrennt.",
    locked: "Das Laufwerk ist gesperrt.",
    in_use: "Das Laufwerk wird gerade verwendet.",
    same_disk: "Quelle und Ziel sind dasselbe Laufwerk.",
    too_small: "Das Ziel ist kleiner als das gesicherte Laufwerk.",
    sector_size: "Das Ziel hat eine andere Sektorgröße als das gesicherte Laufwerk.",
    unsupported_target: "Auf dieses Dateisystem kann DiskReap nicht schreiben.",
    hibernated: "Auf dem Ziel schläft ein Windows. Fahre es zuerst mit Umschalt + „Herunterfahren“ ganz herunter.",
    mount_failed: "Die Partition konnte nicht ein- oder ausgehängt werden.",
    target_full: "Das Ziel ist voll. Das unvollständige Backup wurde gelöscht.",
    wrong_passphrase: "Die Passphrase ist falsch. Es wurde nichts überschrieben.",
    image_corrupt: "Das Backup ist beschädigt oder unvollständig.",
    image_unsupported: "Das Backup stammt von einer anderen Version von DiskReap.",
    tool_failed: "Ein Werkzeug hat abgebrochen. Oft ist das Dateisystem nicht sauber abgemeldet: Starte das System einmal, fahre es ganz herunter und versuche es wieder.",
    io: "Fehler beim Lesen oder Schreiben.",
  },
  logs: {
    title: "Logs",
    description: "Protokoll dieser Sitzung, neueste Einträge zuerst",
    drawer: "Live-Log",
    clear: "Leeren",
    empty: "Keine Einträge",
    search: "Suchen",
    searchLabel: "Logs durchsuchen",
    filter: { all: "Alle", info: "Info", ok: "OK", warn: "Warnungen", error: "Fehler" },
    level: { info: "INFO", ok: "OK", warn: "WARN", error: "FEHLER" },
    source: { scanner: "Scanner", backup: "Backup", verify: "Verify", restore: "Restore" },
    scanned: (n: number) => `${n} Laufwerke eingelesen`,
    mockActive: (reason: string) => `Beispieldaten aktiv: ${reason}`,
    scanFailed: (error: string) => `Laufwerke konnten nicht eingelesen werden: ${error}`,
    jobStarted: (title: string) => `${title} gestartet (Simulation, es wird nichts geschrieben)`,
    jobDone: (title: string) => `${title} abgeschlossen (Simulation)`,
    jobCancelled: (title: string) => `${title} abgebrochen`,
    stepDone: (step: string) => `${step}: fertig`,
    realStarted: (title: string) => `${title} gestartet`,
    realDone: {
      backup: (title: string) => `${title} abgeschlossen. Das Ziel kann abgezogen werden.`,
      verify: (title: string) => `${title} abgeschlossen, das Image ist unbeschädigt.`,
      restore: (title: string) => `${title} abgeschlossen. Schalte aus, zieh den Live-Stick ab und starte neu.`,
    },
    jobFailed: (title: string, error: string) => `${title} fehlgeschlagen: ${error}`,
    attached: (name: string) => `Angeschlossen: ${name}`,
    detached: (name: string) => `Abgezogen: ${name}`,
  },
};

export type Messages = typeof de;

const en: Messages = {
  nav: { label: "Main navigation", dashboard: "Dashboard", backup: "Backup", restore: "Restore", logs: "Logs" },
  language: "Language",
  powerOff: "Power off",
  status: {
    searching: "Looking for drives",
    mock: "Live Mode / Mock",
    ready: "System Ready",
    live: "Started from the live stick",
    system: "Real drives on this system",
  },
  mockReason: {
    forced: "Sample data enabled with DISKREAP_MOCK=1",
    no_partitions: "No partitioned drives found (typical for WSL)",
    scan_failed: "Drives could not be read",
    demo: "Browser demo with sample data",
  },
  kind: { nvme: "NVMe SSD", ssd: "SSD", hdd: "Hard drive", usb: "USB" },
  unknownDrive: "Unknown drive",
  slowUsb: "Slow connection (USB 2), try another port or cable",
  unknown: "unknown",
  free: "Free",
  noPartitions: "No partitions",
  table: { name: "Name", type: "Type", device: "Device", mount: "Mount", usage: "Used / Size" },
  lock: {
    boot_medium: "DiskReap is running from this stick. It can't be overwritten.",
    boot_medium_unknown: "The live stick wasn't recognized. Everything is locked to be safe.",
    read_only: "This drive is read-only.",
  },
  blocked: {
    boot: "Boot medium",
    locked: "Locked",
    isSource: "This is the source",
    inUse: "Currently in use",
    tooSmall: "Too small for this image",
    holdsImage: "Holds the image",
    noTarget: "No suitable partition",
  },
  dashboard: {
    title: "Drives",
    found: (n) => `${n} found,`,
    total: "in total",
    searching: "Looking for drives",
    refresh: "Rescan",
    details: "Details",
    backup: "Back up",
    temperature: "Temperature",
    health: "Drive health",
    smartUnknown: "SMART unknown",
    smartHint: "SMART checks are planned.",
    emptyTitle: "No drives found",
    emptyHint: "Connect a drive and it will show up here.",
    scanError: "Drives could not be read:",
  },
  job: {
    canLeave: "You can switch views, this keeps running.",
    ended: "Job ended",
    running: "Running",
    done: "Simulation finished",
    cancelled: "Cancelled",
    failed: "Failed",
    realDone: "Finished",
    preparing: "Check drives",
    cancelling: "Cancelling",
    restoreIncomplete: "The target drive is only partly written. Run the restore again.",
    simulation: "Simulation",
    simulationHint: "No drives are read or written.",
    cancel: "Cancel",
    close: "Close",
    throughput: "Throughput",
    eta: "Time left (ETA)",
    processed: "Processed",
    of: "of",
  },
  backup: {
    title: "Backup",
    description: "Save a whole drive as a compressed image",
    source: "Source",
    sourceHint: "What should be backed up?",
    target: "Target",
    targetHint: "Where should the image go?",
    options: "Options",
    encrypted: "encrypted",
    compression: "zstd compression",
    level: "Level",
    faster: "Faster",
    smaller: "Smaller",
    verify: "Verify SHA-256",
    verifyHint: "Reads the image again after writing",
    encrypt: "Encrypt",
    encryptHint: "You can't restore without the passphrase",
    passphrase: "Passphrase",
    passphraseHint: (n) => `At least ${n} characters`,
    repeat: "Repeat passphrase",
    mismatch: "The entries differ",
    targetNote: (name) => `to partition ${name}`,
    targetHelp: "The image goes into the folder DiskReap, existing files stay. The target needs a partition with ext4, xfs, btrfs, f2fs, NTFS or exFAT.",
    startReal: "Start backup",
    amount: "To back up",
    back: "Back",
    next: "Next",
    start: "Simulate backup",
    jobTitle: (from, to) => `${from} to ${to}`,
    stepSave: (name) => `Back up ${name}`,
  },
  restore: {
    title: "Restore",
    description: "Verify an image and write it back to a drive",
    samples: "Sample images",
    verify: "Simulate check",
    image: "Image",
    encrypted: "Encrypted",
    target: "Target drive",
    chooseTarget: "Choose a target drive.",
    confirm: (model) => `Overwrite all data on ${model}`,
    start: "Simulate restore",
    startReal: "Start restore",
    verifyReal: "Check image",
    searching: "Looking for backups",
    none: "No backup found. Connect the drive that holds it.",
    listError: "Could not look for backups:",
    on: (path) => `on ${path}`,
    stepTable: "Write partition table",
    verifyTitle: (name) => `Check: ${name}`,
    readManifest: "Read manifest",
    hash: "Compute SHA-256",
    stepWrite: (name) => `Write back ${name}`,
    sampleNames: { workstation: "Full workstation", kernel: "Before the kernel update", laptop: "Laptop" },
  },
  engineError: {
    cancelled: "Cancelled",
    not_live: "Real jobs only run on the live stick.",
    disk_changed: "The chosen drive is gone or a different one. Choose it again.",
    device_lost: "A drive was disconnected while the job was running.",
    locked: "The drive is locked.",
    in_use: "The drive is in use.",
    same_disk: "Source and target are the same drive.",
    too_small: "The target is smaller than the drive in the backup.",
    sector_size: "The target has a different sector size than the drive in the backup.",
    unsupported_target: "DiskReap can't write to this file system.",
    hibernated: "The target holds a hibernated Windows. Shut it down fully first, with Shift + Shut down.",
    mount_failed: "The partition could not be mounted or unmounted.",
    target_full: "The target is full. The incomplete backup was deleted.",
    wrong_passphrase: "Wrong passphrase. Nothing was overwritten.",
    image_corrupt: "The backup is damaged or incomplete.",
    image_unsupported: "The backup comes from a different version of DiskReap.",
    tool_failed: "A tool stopped with an error. Often the file system was not shut down cleanly: start that system once, shut it down fully and try again.",
    io: "Reading or writing failed.",
  },
  logs: {
    title: "Logs",
    description: "This session, newest entries first",
    drawer: "Live log",
    clear: "Clear",
    empty: "No entries",
    search: "Search",
    searchLabel: "Search logs",
    filter: { all: "All", info: "Info", ok: "OK", warn: "Warnings", error: "Errors" },
    level: { info: "INFO", ok: "OK", warn: "WARN", error: "ERROR" },
    source: { scanner: "Scanner", backup: "Backup", verify: "Verify", restore: "Restore" },
    scanned: (n) => `${n} drives scanned`,
    mockActive: (reason) => `Sample data active: ${reason}`,
    scanFailed: (error) => `Drives could not be read: ${error}`,
    jobStarted: (title) => `${title} started (simulation, nothing is written)`,
    jobDone: (title) => `${title} finished (simulation)`,
    jobCancelled: (title) => `${title} cancelled`,
    stepDone: (step) => `${step}: done`,
    realStarted: (title) => `${title} started`,
    realDone: {
      backup: (title) => `${title} finished. You can unplug the target.`,
      verify: (title) => `${title} finished, the image is intact.`,
      restore: (title) => `${title} finished. Power off, unplug the live stick and start again.`,
    },
    jobFailed: (title, error) => `${title} failed: ${error}`,
    attached: (name) => `Connected: ${name}`,
    detached: (name) => `Disconnected: ${name}`,
  },
};

export const messages: Record<Lang, Messages> = { de, en };

/** Text, der erst beim Anzeigen übersetzt wird. So wechseln auch Logs und Jobs die Sprache. */
export type Text = (t: Messages) => string;

const STORAGE_KEY = "diskreap.lang";

/** Gespeicherte Wahl, sonst Systemsprache, sonst Englisch. */
export function initialLang(saved: string | null, system: string): Lang {
  if (saved === "de" || saved === "en") return saved;
  return system.toLowerCase().startsWith("de") ? "de" : "en";
}

interface I18n {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: Messages;
  format: ReturnType<typeof createFormat>;
}

const Context = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => initialLang(localStorage.getItem(STORAGE_KEY), navigator.language));
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  // Eine andere Seite desselben Ursprungs hat die Sprache gewechselt, z. B. die Projektseite um die Demo.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && (e.newValue === "de" || e.newValue === "en")) setLang(e.newValue);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const value = useMemo<I18n>(
    () => ({
      lang,
      setLang: (next) => {
        localStorage.setItem(STORAGE_KEY, next);
        setLang(next);
      },
      t: messages[lang],
      format: createFormat(lang),
    }),
    [lang],
  );
  return <Context value={value}>{children}</Context>;
}

export function useI18n(): I18n {
  const value = useContext(Context);
  if (!value) throw new Error("useI18n braucht einen I18nProvider");
  return value;
}
