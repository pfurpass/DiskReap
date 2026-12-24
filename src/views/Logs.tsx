import { Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { LogList } from "../components/LogList";
import { Button, PageHeader, Panel } from "../components/ui";
import { useI18n } from "../lib/i18n";
import type { LogEntry, LogLevel } from "../lib/types";

const filters = ["all", "info", "ok", "warn", "error"] as const;

export function Logs({ logs, onClear }: { logs: LogEntry[]; onClear: () => void }) {
  const { t } = useI18n();
  const [level, setLevel] = useState<LogLevel | "all">("all");
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const visible = logs.filter(
    (l) =>
      (level === "all" || l.level === level) && (!needle || `${t.logs.source[l.source]} ${l.message(t)}`.toLowerCase().includes(needle)),
  );

  return (
    <div className="flex h-full flex-col">
      <PageHeader title={t.logs.title} description={t.logs.description}>
        <Button onClick={onClear} disabled={logs.length === 0}>
          <Trash2 className="size-4" /> {t.logs.clear}
        </Button>
      </PageHeader>
      <div className="mb-3 flex items-center justify-between gap-4">
        <div className="flex gap-1 rounded-md border border-line p-0.5">
          {filters.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={level === f}
              onClick={() => setLevel(f)}
              className={`h-8 rounded px-3 text-[13px] font-medium transition-colors ${
                level === f ? "bg-raised text-ink" : "text-soft hover:text-ink"
              }`}
            >
              {t.logs.filter[f]}
            </button>
          ))}
        </div>
        <label className="flex h-9 w-64 items-center gap-2 rounded-md border border-line-strong px-3 focus-within:border-ink">
          <Search className="size-4 text-faint" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.logs.search}
            aria-label={t.logs.searchLabel}
            className="w-full bg-transparent outline-none placeholder:text-faint"
          />
        </label>
      </div>
      <Panel className="min-h-0 flex-1 overflow-y-auto py-2">
        <LogList entries={visible} />
      </Panel>
    </div>
  );
}
