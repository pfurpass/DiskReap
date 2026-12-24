// Ersatz für "@tauri-apps/api/core" und "…/event" im Browser: liefert die Beispieldaten der App.
import type { DiskReport } from "../../src/lib/types";
import disks from "./disks.json";

export async function invoke(command: string): Promise<DiskReport> {
  if (command !== "get_disks") throw new Error(`Unbekannter Befehl: ${command}`);
  // Kurze Pause, damit "Neu einlesen" sichtbar reagiert.
  await new Promise((resolve) => setTimeout(resolve, 250));
  return {
    source: "mock",
    mockReason: "demo",
    mockCode: "demo",
    liveSystem: false,
    disks: disks as DiskReport["disks"],
  };
}

/** Die Engine läuft nur auf dem Live-Stick, die Demo startet nie einen echten Vorgang. */
export class Channel {}

/** Im Browser kommen und gehen keine Laufwerke. */
export async function listen() {
  return () => {};
}
