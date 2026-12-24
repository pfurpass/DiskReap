import { useI18n, type Messages } from "../lib/i18n";
import { partitionColor, partitionName } from "../lib/format";
import type { Disk } from "../lib/types";

function segmentsOf(disk: Disk, t: Messages) {
  const used = disk.partitions.map((p) => ({
    key: p.path,
    name: partitionName(p),
    fs: p.filesystem ?? t.unknown,
    bytes: p.sizeBytes,
    used: p.usedBytes,
    color: partitionColor(p) as string | null,
  }));
  if (disk.unallocatedBytes === 0) return used;
  return [
    ...used,
    { key: "free", name: t.free, fs: "", bytes: disk.unallocatedBytes, used: null, color: null },
  ];
}

/** Partitionen proportional zur Größe. Der kräftige Teil ist belegt. */
export function PartitionBar({ disk, large = false }: { disk: Disk; large?: boolean }) {
  const { t, format } = useI18n();
  const segments = segmentsOf(disk, t);
  if (segments.length === 0) return <p className="text-[13px] text-faint">{t.noPartitions}</p>;
  return (
    <div className={`flex gap-px overflow-hidden rounded-sm ${large ? "h-9" : "h-2"}`}>
      {segments.map((s) => (
        <div
          key={s.key}
          title={`${s.name} ${s.fs}, ${format.bytes(s.bytes)}`}
          // Die Mindestbreite hält kleine EFI-Partitionen sichtbar.
          style={{ flex: `${s.bytes} 1 0`, minWidth: large ? 6 : 4 }}
          className={`relative ${s.color ? "" : "stripes"}`}
        >
          {s.color && (
            <>
              <div className="absolute inset-0" style={{ background: s.color, opacity: s.used === null ? 0.7 : 0.28 }} />
              {s.used !== null && (
                <div
                  className="absolute inset-y-0 left-0"
                  style={{ background: s.color, width: `${Math.min(100, (s.used / s.bytes) * 100)}%` }}
                />
              )}
            </>
          )}
        </div>
      ))}
    </div>
  );
}

export function PartitionLegend({ disk }: { disk: Disk }) {
  const { t, format } = useI18n();
  return (
    <ul className="flex flex-wrap gap-x-7 gap-y-2">
      {segmentsOf(disk, t).map((s) => (
        <li key={s.key} className="flex items-baseline gap-2">
          <span
            className={`size-2 rounded-[2px] ${s.color ? "" : "border border-faint"}`}
            style={s.color ? { background: s.color } : undefined}
          />
          <span className="font-medium">{s.name}</span>
          <span className="data text-xs text-soft">{format.bytes(s.bytes)}</span>
        </li>
      ))}
    </ul>
  );
}

export function PartitionTable({ disk }: { disk: Disk }) {
  const { t, format } = useI18n();
  return (
    <table className="w-full table-fixed text-left">
      <thead className="text-xs text-faint">
        <tr className="border-b border-line">
          <th className="w-[14%] py-2 font-medium">{t.table.name}</th>
          <th className="w-[8%] font-medium">{t.table.type}</th>
          <th className="w-[15%] font-medium">{t.table.device}</th>
          <th className="font-medium">UUID</th>
          <th className="w-[9%] font-medium">{t.table.mount}</th>
          <th className="w-[19%] text-right font-medium">{t.table.usage}</th>
        </tr>
      </thead>
      <tbody className="data select-text text-xs">
        {disk.partitions.map((p) => (
          <tr key={p.path} className="border-b border-line last:border-0">
            <td className="truncate py-2 pr-3 font-sans text-sm font-medium tracking-normal">
              <span
                className="mr-2 inline-block size-2 rounded-[2px]"
                style={{ background: partitionColor(p) }}
              />
              {partitionName(p)}
            </td>
            <td className="truncate pr-3 text-soft">{p.filesystem ?? "–"}</td>
            <td className="truncate pr-3 text-soft">{p.path}</td>
            <td className="truncate pr-3 text-soft" title={p.uuid ?? undefined}>
              {p.uuid ?? "–"}
            </td>
            <td className="truncate pr-3 text-soft">{p.mountPoints.join(", ") || "–"}</td>
            <td className="whitespace-nowrap text-right">
              <span className="text-soft">{p.usedBytes === null ? "–" : format.bytes(p.usedBytes)} / </span>
              {format.bytes(p.sizeBytes)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
