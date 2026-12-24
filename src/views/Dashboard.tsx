import { ChevronDown, HardDriveDownload, RefreshCw } from "lucide-react";
import { useState } from "react";
import { DiskIcon, LockBadge } from "../components/DiskParts";
import { PartitionBar, PartitionLegend, PartitionTable } from "../components/PartitionBar";
import { Badge, Button, PageHeader, Panel } from "../components/ui";
import { useI18n } from "../lib/i18n";
import type { Disk, DiskReport } from "../lib/types";

function DiskCard({ disk, index, onBackup }: { disk: Disk; index: number; onBackup: () => void }) {
  const { t, format } = useI18n();
  const [open, setOpen] = useState(false);
  const locked = disk.lock === "boot_medium";
  return (
    <Panel className="px-5 py-4">
      <div className="flex items-center gap-4">
        <DiskIcon disk={disk} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold">{disk.model || t.unknownDrive}</h2>
          <p className="truncate text-[13px] text-faint">
            Disk {index}, {t.kind[disk.kind]} <span className="data ml-1 text-xs">{disk.path}</span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {disk.lock && <LockBadge lock={disk.lock} />}
          {disk.temperatureCelsius !== null && <Badge title={t.dashboard.temperature}>{disk.temperatureCelsius} °C</Badge>}
          {disk.health === "good" ? (
            <Badge tone="good" title={t.dashboard.health}>
              GOOD
            </Badge>
          ) : (
            <Badge title={t.dashboard.smartHint}>{t.dashboard.smartUnknown}</Badge>
          )}
        </div>
        <p className="data w-24 shrink-0 text-right text-lg font-medium">{format.bytes(disk.sizeBytes)}</p>
      </div>

      <div className="mt-4">
        <PartitionBar disk={disk} large />
      </div>

      {open && (
        <div className="mt-2">
          <PartitionTable disk={disk} />
        </div>
      )}
      <div className="mt-3 flex items-center justify-between gap-6">
        {open ? <span /> : <PartitionLegend disk={disk} />}
        <div className="flex shrink-0 gap-1">
          {disk.partitions.length > 0 && (
            <Button variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
              {t.dashboard.details}
              <ChevronDown className={`size-4 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
            </Button>
          )}
          {!locked && (
            <Button onClick={onBackup}>
              <HardDriveDownload className="size-4" /> {t.dashboard.backup}
            </Button>
          )}
        </div>
      </div>
    </Panel>
  );
}

export function Dashboard({
  report,
  loading,
  onRefresh,
  onBackup,
}: {
  report: DiskReport | null;
  loading: boolean;
  onRefresh: () => void;
  onBackup: (path: string) => void;
}) {
  const { t, format } = useI18n();
  const disks = report?.disks ?? [];
  const total = disks.reduce((sum, d) => sum + d.sizeBytes, 0);
  return (
    <>
      <PageHeader
        title={t.dashboard.title}
        description={
          report ? (
            <>
              {t.dashboard.found(disks.length)} <span className="data text-[13px]">{format.bytes(total)}</span> {t.dashboard.total}
            </>
          ) : (
            t.dashboard.searching
          )
        }
      >
        <Button onClick={onRefresh} disabled={loading}>
          <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /> {t.dashboard.refresh}
        </Button>
      </PageHeader>
      <div className="flex flex-col gap-3">
        {disks.map((disk, i) => (
          <DiskCard key={disk.path} disk={disk} index={i} onBackup={() => onBackup(disk.path)} />
        ))}
        {report && disks.length === 0 && (
          <Panel className="p-10 text-center">
            <p className="font-medium">{t.dashboard.emptyTitle}</p>
            <p className="mt-1 text-soft">{t.dashboard.emptyHint}</p>
          </Panel>
        )}
      </div>
    </>
  );
}
