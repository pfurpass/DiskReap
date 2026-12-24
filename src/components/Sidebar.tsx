import { ArchiveRestore, HardDriveDownload, LayoutDashboard, Power, ScrollText } from "lucide-react";
import { type Lang, type Messages, useI18n } from "../lib/i18n";
import type { Job } from "../lib/simulation";
import { progress } from "../lib/simulation";
import type { DiskReport, ViewId } from "../lib/types";
import { Button } from "./ui";

const items = [
  { id: "dashboard", icon: LayoutDashboard },
  { id: "backup", icon: HardDriveDownload },
  { id: "restore", icon: ArchiveRestore },
  { id: "logs", icon: ScrollText },
] as const;

const languages: { id: Lang; label: string; name: string }[] = [
  { id: "de", label: "DE", name: "Deutsch" },
  { id: "en", label: "EN", name: "English" },
];

function LanguageSwitch() {
  const { lang, setLang, t } = useI18n();
  return (
    <div role="group" aria-label={t.language} className="flex rounded-md border border-line p-0.5">
      {languages.map(({ id, label, name }) => (
        <button
          key={id}
          type="button"
          lang={id}
          title={name}
          aria-label={name}
          aria-pressed={lang === id}
          onClick={() => setLang(id)}
          className={`data h-7 flex-1 rounded text-xs font-medium transition-colors duration-150 ${
            lang === id ? "bg-raised text-ink" : "text-faint hover:text-ink"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function status(report: DiskReport | null, t: Messages) {
  if (!report) return { dot: "bg-faint", label: t.status.searching, hint: "" };
  if (report.source === "mock") {
    return { dot: "bg-warn", label: t.status.mock, hint: report.mockCode ? t.mockReason[report.mockCode] : "" };
  }
  return {
    dot: "bg-good",
    label: t.status.ready,
    hint: report.liveSystem ? t.status.live : t.status.system,
  };
}

export function Sidebar({
  view,
  onNavigate,
  report,
  job,
  onPowerOff,
}: {
  view: ViewId;
  onNavigate: (view: ViewId) => void;
  report: DiskReport | null;
  job: Job | null;
  onPowerOff: () => void;
}) {
  const { t } = useI18n();
  const { dot, label, hint } = status(report, t);
  const jobView = job?.kind === "backup" ? "backup" : "restore";
  return (
    <aside className="flex w-52 shrink-0 flex-col border-r border-line">
      <div className="flex h-16 items-center gap-2.5 px-5">
        <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true">
          <path
            d="M5 4h6.5C16.7 4 20 7.1 20 12s-3.3 8-8.5 8H5z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <circle cx="11.5" cy="12" r="2" fill="currentColor" />
        </svg>
        <span className="text-base font-semibold tracking-tight">DiskReap</span>
      </div>

      <nav aria-label={t.nav.label} className="flex flex-col gap-0.5 px-3">
        {items.map(({ id, icon: Icon }) => {
          const active = view === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => onNavigate(id)}
              className={`flex h-9 items-center gap-2.5 rounded-md px-2.5 text-left font-medium transition-colors duration-150 ${
                active ? "bg-raised text-ink" : "text-soft hover:text-ink"
              }`}
            >
              <Icon className="size-4" />
              <span className="flex-1">{t.nav[id]}</span>
              {job?.state === "running" && jobView === id && (
                <span className="data text-xs text-ink">{Math.floor(progress(job) * 100)} %</span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="mt-auto px-3 pb-3">
        <LanguageSwitch />
      </div>
      <div className="border-t border-line px-5 py-4">
        <div className="flex items-center gap-2 text-[13px] font-medium">
          <span className={`size-2 rounded-full ${dot}`} />
          {label}
        </div>
        {hint && <p className="mt-1 text-xs leading-[18px] text-faint">{hint}</p>}
        {report?.liveSystem && (
          <Button className="mt-3 w-full" disabled={job?.state === "running"} onClick={onPowerOff}>
            <Power className="size-4" />
            {t.powerOff}
          </Button>
        )}
      </div>
    </aside>
  );
}
