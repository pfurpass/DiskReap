import { useI18n } from "../lib/i18n";
import type { LogEntry, LogLevel } from "../lib/types";

export const levelColor: Record<LogLevel, string> = {
  info: "text-faint",
  ok: "text-good",
  warn: "text-warn",
  error: "text-bad",
};

/** Neueste Einträge zuerst. */
export function LogList({ entries }: { entries: LogEntry[] }) {
  const { t, format } = useI18n();
  if (entries.length === 0) return <p className="px-5 py-3 text-faint">{t.logs.empty}</p>;
  return (
    <ol className="data select-text text-xs [word-spacing:normal]">
      {[...entries].reverse().map((e) => (
        <li key={e.id} className="flex gap-4 px-5 py-1 hover:bg-raised">
          <time className="shrink-0 text-faint">{format.time(e.time)}</time>
          <span className={`w-12 shrink-0 font-medium ${levelColor[e.level]}`}>{t.logs.level[e.level]}</span>
          <span className="w-14 shrink-0 text-soft">{t.logs.source[e.source]}</span>
          <span className="min-w-0 break-words">{e.message(t)}</span>
        </li>
      ))}
    </ol>
  );
}
