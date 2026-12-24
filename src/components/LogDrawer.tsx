import { ChevronUp } from "lucide-react";
import { useState } from "react";
import { useI18n } from "../lib/i18n";
import type { LogEntry } from "../lib/types";
import { LogList, levelColor } from "./LogList";

/** Leiste am unteren Rand mit der neuesten Meldung, aufklappbar zum Live-Log. */
export function LogDrawer({ logs }: { logs: LogEntry[] }) {
  const [open, setOpen] = useState(false);
  const { t } = useI18n();
  const last = logs.at(-1);
  return (
    <section aria-label={t.logs.drawer} className="shrink-0 border-t border-line bg-panel">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="log-drawer"
        onClick={() => setOpen(!open)}
        className="flex h-10 w-full items-center gap-4 px-5 text-left transition-colors duration-150 -outline-offset-2! hover:bg-raised"
      >
        <span className="shrink-0 text-[13px] font-medium">{t.logs.drawer}</span>
        {last && !open && (
          <span className="data flex min-w-0 gap-3 text-xs [word-spacing:normal]">
            <span className={`shrink-0 font-medium ${levelColor[last.level]}`}>
              {t.logs.level[last.level]}
            </span>
            <span className="truncate text-soft">{last.message(t)}</span>
          </span>
        )}
        <ChevronUp
          className={`ml-auto size-4 shrink-0 text-soft transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>
      <div id="log-drawer" hidden={!open} className="h-48 overflow-y-auto border-t border-line py-2">
        {open && <LogList entries={logs.slice(-200)} />}
      </div>
    </section>
  );
}
