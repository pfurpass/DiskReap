import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useRef, useState } from "react";
import { LogDrawer } from "./components/LogDrawer";
import { Sidebar } from "./components/Sidebar";
import { useI18n } from "./lib/i18n";
import type { Disk, DiskReport, LogEntry, ViewId } from "./lib/types";
import { type AddLog, useJob } from "./lib/useJob";
import { Backup, type BackupStep } from "./views/Backup";
import { Dashboard } from "./views/Dashboard";
import { Logs } from "./views/Logs";
import { Restore } from "./views/Restore";

const MAX_LOGS = 1000;
const NO_DISKS: Disk[] = [];

const sameDisk = (a: Disk) => (b: Disk) => a.path === b.path && a.serial === b.serial && a.sizeBytes === b.sizeBytes;

export default function App() {
  const { t } = useI18n();
  const [view, setView] = useState<ViewId>("dashboard");
  const [report, setReport] = useState<DiskReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [backupStep, setBackupStep] = useState<BackupStep>(0);
  const [sourcePath, setSourcePath] = useState<string | null>(null);

  const nextId = useRef(0);
  const addLog = useCallback<AddLog>((level, source, message) => {
    const entry: LogEntry = { id: nextId.current++, time: new Date(), level, source, message };
    setLogs((old) => [...old, entry].slice(-MAX_LOGS));
  }, []);

  const controls = useJob(addLog);

  const known = useRef<Disk[]>([]);
  const refresh = useCallback(async (hotplug = false) => {
    if (!hotplug) setLoading(true);
    try {
      const next = await invoke<DiskReport>("get_disks");
      const before = known.current;
      known.current = next.disks;
      setReport(next);
      setError(null);
      if (hotplug) {
        const name = (d: Disk, unknown: string) => `${d.model || unknown} (${d.path})`;
        for (const d of next.disks.filter((d) => !before.some(sameDisk(d)))) {
          addLog("ok", "scanner", (m) => m.logs.attached(name(d, m.unknownDrive)));
        }
        for (const d of before.filter((d) => !next.disks.some(sameDisk(d)))) {
          addLog("warn", "scanner", (m) => m.logs.detached(name(d, m.unknownDrive)));
        }
        return;
      }
      addLog("ok", "scanner", (m) => m.logs.scanned(next.disks.length));
      const { mockCode } = next;
      if (mockCode) addLog("warn", "scanner", (m) => m.logs.mockActive(m.mockReason[mockCode]));
    } catch (e) {
      setError(String(e));
      addLog("error", "scanner", (m) => m.logs.scanFailed(String(e)));
    } finally {
      setLoading(false);
    }
  }, [addLog]);

  // StrictMode führt Effekte in der Entwicklung doppelt aus.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void refresh();
    // Das Backend meldet jedes An- und Abstecken, die App läuft bis zum Schluss mit.
    void listen("disks-changed", () => void refresh(true));
  }, [refresh]);

  const disks = report?.disks ?? NO_DISKS;
  const live = report?.liveSystem ?? false;

  return (
    <div className="flex h-full">
      <Sidebar
        view={view}
        onNavigate={setView}
        report={report}
        job={controls.job}
        onPowerOff={() => void invoke("power_off")}
      />
      <div className="flex min-w-0 flex-1 flex-col">
      <main className="min-h-0 flex-1 overflow-y-auto">
        {/* Nur die Logs scrollen intern und brauchen eine feste Höhe. */}
        <div className={`mx-auto max-w-5xl px-8 py-6 ${view === "logs" ? "h-full" : ""}`}>
          {error && (
            <p role="alert" className="mb-4 rounded-lg border border-bad/40 bg-bad/10 px-4 py-3 text-bad">
              {t.dashboard.scanError} {error}
            </p>
          )}
          {view === "dashboard" && (
            <Dashboard
              report={report}
              loading={loading}
              onRefresh={() => void refresh()}
              onBackup={(path) => {
                if (!controls.running) {
                  setSourcePath(path);
                  setBackupStep(1);
                }
                setView("backup");
              }}
            />
          )}
          {/* Backup und Restore bleiben eingehängt, damit die Auswahl beim Wechseln erhalten bleibt. */}
          <div hidden={view !== "backup"}>
            <Backup
              disks={disks}
              sourcePath={sourcePath}
              onSourceChange={setSourcePath}
              step={backupStep}
              onStep={setBackupStep}
              controls={controls}
              live={live}
            />
          </div>
          <div hidden={view !== "restore"}>
            {/* Neu aufbauen, sobald feststeht, ob es echte oder Beispiel-Images gibt. */}
            <Restore key={String(live)} disks={disks} controls={controls} live={live} visible={view === "restore"} />
          </div>
          {view === "logs" && <Logs logs={logs} onClear={() => setLogs([])} />}
        </div>
      </main>
      {view !== "logs" && <LogDrawer logs={logs} />}
      </div>
    </div>
  );
}
