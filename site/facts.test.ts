// Die Seite beschreibt, was der Code tut. Diese Tests lesen beides und schlagen an,
// sobald eine Zahl, ein Befehl oder ein Name auf der Seite nicht mehr zum Code passt.
import { expect, test } from "vitest";
import license from "../LICENSE?raw";
import makefile from "../Makefile?raw";
import readmeDe from "../README.de.md?raw";
import readme from "../README.md?raw";
import entry from "../iso/efiboot/loader/entries/01-diskreap.conf?raw";
import loader from "../iso/efiboot/loader/loader.conf?raw";
import service from "../iso/airootfs/etc/systemd/system/diskreap.service?raw";
import isoPackages from "../iso/packages.x86_64?raw";
import profile from "../iso/profiledef.sh?raw";
import syslinux from "../iso/syslinux/syslinux.cfg?raw";
import vitePackage from "../node_modules/vite/package.json?raw";
import vitestPackage from "../node_modules/vitest/package.json?raw";
import packageJson from "../package.json";
import cargo from "../src-tauri/Cargo.toml?raw";
import capability from "../src-tauri/capabilities/default.json";
import manifest from "../src-tauri/src/engine/manifest.rs?raw";
import engine from "../src-tauri/src/engine/mod.rs?raw";
import engineTests from "../src-tauri/src/engine/tests.rs?raw";
import tools from "../src-tauri/src/engine/tools.rs?raw";
import scannerTests from "../src-tauri/src/scanner/tests.rs?raw";
import scanner from "../src-tauri/src/scanner.rs?raw";
import tauriConf from "../src-tauri/tauri.conf.json";
import app from "../src/App.tsx?raw";
import sampleImages from "../src/lib/sampleImages.ts?raw";
import simulation from "../src/lib/simulation.ts?raw";
import backup from "../src/views/Backup.tsx?raw";
import restore from "../src/views/Restore.tsx?raw";
import disks from "./demo/disks.json";
import html from "./index.html?raw";
import { german } from "./texts";
import siteConfig from "./vite.config.ts?raw";

const plain = (markup: string) =>
  markup
    .replace(/<[^>]*>/g, "")
    .replace(/&#8288;/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
/** Englischer Text eines übersetzten Elements, ohne Auszeichnung. */
function text(key: string) {
  const found = html.match(new RegExp(`<(\\w+)\\b[^>]*\\bdata-t="${key}"[^>]*>([\\s\\S]*?)</\\1>`));
  if (!found) throw new Error(`Kein Element mit data-t="${key}"`);
  return plain(found[2]);
}
/** Inhalt des ersten Elements, dessen Start-Tag zum Muster passt, bis zum nächsten Vorkommen von `end`. */
function block(start: RegExp, end: string) {
  const from = html.search(start);
  if (from < 0) throw new Error(`Nicht gefunden: ${start}`);
  return html.slice(from, html.indexOf(end, from));
}
const codes = (markup: string) => [...markup.matchAll(/<code>(.*?)<\/code>/g)].map((m) => plain(m[1]));
const number = (source: string, pattern: RegExp) => {
  const found = source.match(pattern);
  if (!found) throw new Error(`Nicht im Quelltext: ${pattern}`);
  return Number(found[1]);
};
const lines = (source: string) => source.split("\n").map((line) => line.trim());

test("der lsblk-Befehl auf der Seite ist der, den der Scanner startet", () => {
  const columns = scanner.match(/const COLUMNS: &str = "([A-Z,]+)"/)![1];
  const args = [...scanner.match(/\.args\(\[(.*?), COLUMNS\]\)/)![1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  expect(scanner).toContain('Command::new("lsblk")');
  const shown = plain(block(/<div class="cmd"/, "</pre>")).trim();
  expect(shown).toBe(`lsblk ${args.join(" ")} ${columns}`);
  // Jede Spalte ist genau einmal erklärt.
  const explained = [...block(/<dl class="cols"/, "</dl>").matchAll(/<dt>(.*?)<\/dt>/g)].flatMap((m) => codes(m[1]));
  expect(explained.sort()).toEqual(columns.split(",").sort());
});

test("nur die Engine schreibt, und nur auf dem Live-Stick", () => {
  const sources = import.meta.glob<string>("../src-tauri/src/**/*.rs", { query: "?raw", import: "default", eager: true });
  const names = Object.keys(sources).filter((name) => !name.endsWith("tests.rs"));
  const outside = names.filter((name) => !name.includes("/engine/")).map((name) => sources[name]);
  expect(outside.length).toBeGreaterThan(3);
  for (const source of outside) {
    expect(source).not.toMatch(/File::create|OpenOptions|fs::write|write_all|partclone|sfdisk|\bdd\b/);
    expect([...source.matchAll(/Command::new\("([^"]+)"\)/g)].filter((m) => m[1] !== "lsblk")).toEqual([]);
  }
  const commands = [...names.map((name) => sources[name]).join("\n").matchAll(/#\[tauri::command(?:\(async\))?\]\s*pub fn (\w+)/g)].map((m) => m[1]);
  expect(commands.sort()).toEqual(["cancel_job", "get_disks", "list_images", "power_off", "start_job"]);
  // Beide Wege in die Engine prüfen zuerst, ob DiskReap vom Live-Stick läuft.
  expect(engine).toMatch(/pub fn list_images\(&self\)[^{]*\{\s*if !scanner::is_live\(\)/);
  expect(engine).toMatch(/if scanner::is_live\(\) \{\s*Job::new\(/);
  // Vor dem Überschreiben: Image prüfen, Laufwerke neu einlesen, exklusiv öffnen.
  const restore = engine.slice(engine.indexOf("fn restore("));
  const order = ["self.check_files(", "let disk = writable_disk(", "O_EXCL", "write_partition_table("].map((part) => restore.indexOf(part));
  expect(order.every((at, i) => at > (order[i - 1] ?? 0))).toBe(true);
  expect(cargo).toMatch(/unsafe_code = "forbid"/);
  expect(capability.permissions).toEqual(["core:default"]);
  // Die Richtlinie erlaubt nur eigene Dateien und den Kanal zum Backend.
  const remote = tauriConf.app.security.csp.match(/\b(?:https?|wss?):\/\/[^\s;]+/g);
  expect(remote).toEqual(["http://ipc.localhost"]);
});

test("genannte Dateisysteme sind die der Engine", () => {
  const cloned = [...tools.slice(tools.indexOf("fn partclone_for")).matchAll(/"(\w+)"(?= \||\s*=> "partclone)/g)].map((m) => m[1]);
  expect(cloned.sort()).toEqual(["btrfs", "exfat", "ext2", "ext3", "ext4", "f2fs", "hfsplus", "ntfs", "vfat", "xfs"]);
  for (const key of ["planNote", "a4"]) expect(text(key)).toContain("ext2/3/4, btrfs, XFS, F2FS, NTFS, FAT, exFAT and HFS+");
});

test("Zahlen im Rundgang stammen aus der App", () => {
  const min = number(backup, /min=\{(\d+)\}/);
  const max = number(backup, /max=\{(\d+)\}/);
  const preset = number(backup, /\[level, setLevel\] = useState\((\d+)\)/);
  expect(text("t2b")).toContain(`level ${min} (faster) to ${max} (smaller). The wizard starts at ${preset}.`);
  expect(backup).toMatch(/\[verify, setVerify\] = useState\(true\)/);
  expect(backup).toMatch(/\[encrypt, setEncrypt\] = useState\(false\)/);
  expect(text("t2d")).toContain(`at least ${number(backup, /MIN_PASSPHRASE = (\d+)/)} characters`);
  expect(text("t3d")).toContain(`about ${number(simulation, /SIMULATED_SECONDS = (\d+)/)} seconds`);
  expect(text("t5c")).toContain(`${number(app, /MAX_LOGS = (\d+)/).toLocaleString("en-US")} entries`);
  expect(sampleImages.match(/\bid: "/g)).toHaveLength(3);
  expect(text("t4a")).toContain("three sample images");
  // Die Gründe, aus denen ein Restore-Ziel abgelehnt wird.
  expect(restore).toMatch(/disk\.inUse/);
  expect(restore).toMatch(/disk\.sizeBytes < image\.sourceBytes/);
  expect(restore).toMatch(/disk\.path === image\.info\?\.diskPath/);
});

test("die Beispielzahlen der Seite sind die der Beispieldaten", () => {
  const used = disks[0].partitions.reduce((sum, p) => sum + p.usedBytes, 0);
  expect(Math.round(used / 1e9)).toBe(426);
  expect(sampleImages).toMatch(/dataBytes: 426e9,\s*storedBytes: 231e9/);
  expect(text("a5")).toContain("426 GB of data become an image of 231 GB");
  // Die Skizze des Manifests zeigt das erste Beispiel-Laufwerk.
  const sketch = plain(block(/<figure class="code manifest"/, "</pre>"));
  expect(sketch).toContain(`"model": "${disks[0].model}"`);
  expect(sketch).toContain(`"size_bytes": ${disks[0].sizeBytes}`);
});

test("die Skizze des Manifests benutzt nur Felder der Engine", () => {
  const sketch = plain(block(/<figure class="code manifest"/, "</pre>"));
  const fields = new Set([...manifest.matchAll(/pub (\w+):/g)].map((m) => m[1]));
  const keys = [...sketch.matchAll(/"(\w+)":/g)].map((m) => m[1]);
  expect(keys.length).toBeGreaterThan(10);
  expect(keys.filter((key) => !fields.has(key))).toEqual([]);
  expect(sketch).toContain(`"format_version": ${number(manifest, /MANIFEST_FORMAT_VERSION: u32 = (\d+)/)}`);
  expect(sketch).toContain(`"tool_version": "${packageJson.version}"`);
  // Jede andere Version wird abgelehnt.
  expect(manifest).toContain("if found != MANIFEST_FORMAT_VERSION");
});

test("was die Seite über den Live-Stick zeigt, steht so im ISO-Profil", () => {
  const packages = lines(isoPackages).filter((line) => line && !line.startsWith("#"));
  expect(codes(text("also4") && block(/data-t="also4"/, "</li>"))).toEqual(packages);

  // Beide Menüs starten nach 3 Sekunden; syslinux zählt in Zehntelsekunden.
  expect(number(loader, /^timeout (\d+)$/m)).toBe(3);
  expect(number(syslinux, /^TIMEOUT (\d+)$/m)).toBe(30);
  expect(text("b1d")).toContain("after 3 seconds");
  const title = entry.match(/^title\s+(.*)$/m)![1];
  expect(plain(block(/id="skip-boot"/, "</button>")).split(">").pop()).toBe(title);

  const sources: Record<string, string[]> = {
    "iso/efiboot/loader/": [...lines(loader), ...lines(entry)],
    "iso/efiboot/loader/entries/01-diskreap.conf": entry.match(/^options (.*)$/m)![1].split(" ").concat("options"),
    "iso/airootfs/etc/systemd/system/diskreap.service": lines(service),
  };
  const files = [...html.matchAll(/<figure class="file">\s*<figcaption><code>(.*?)<\/code><\/figcaption>\s*<pre[^>]*><code>([\s\S]*?)<\/code><\/pre>/g)];
  expect(files).toHaveLength(4);
  for (const [, path, snippet] of files) {
    const known = sources[path];
    expect(known, path).toBeDefined();
    const shown = lines(plain(snippet)).filter(Boolean);
    const parts = path.endsWith(".conf") ? shown.flatMap((line) => line.split(" ")).filter((part) => part !== "…") : shown;
    expect(parts.map((part) => part.replace(/\s+/g, " ")).filter((part) => !known.map((k) => k.replace(/\s+/g, " ")).includes(part))).toEqual([]);
  }
  expect(syslinux).toMatch(/^APPEND .*archisosearchuuid=%ARCHISO_UUID% copytoram=y/m);
  expect(service).toMatch(/^Environment=WLR_RENDERER_ALLOW_SOFTWARE=1$/m);
  expect(service).toMatch(/^StartLimitIntervalSec=0$/m);
  expect(profile).toMatch(/bootmodes=\('bios\.syslinux'\s+'uefi\.systemd-boot'\)/);
  expect(profile).toMatch(/airootfs_image_type="squashfs"\s+airootfs_image_tool_options=\('-comp' 'zstd'\)/);
  // Der Scanner erkennt den Stick an genau diesen Stellen.
  expect(scanner).toContain('"archisosearchuuid"');
  expect(scanner).toContain("/run/archiso/bootmnt");
});

test("die Lizenz ist überall dieselbe", () => {
  expect(license).toMatch(/GNU GENERAL PUBLIC LICENSE\s+Version 3/);
  expect(packageJson.license).toBe("GPL-3.0-only");
  expect(cargo).toContain('license = "GPL-3.0-only"');
  expect(text("a12")).toContain("GNU General Public License, version 3");
  expect(readme).toContain("GNU General Public License, version 3");
  expect(readmeDe).toContain("GNU General Public License, Version 3");
});

test("Versionen und Voraussetzungen stimmen", () => {
  expect(text("buildLead")).toContain(`Rust ${cargo.match(/rust-version = "([\d.]+)"/)![1]} or newer and Node.js 22.12 or a newer LTS release`);
  for (const dependency of [vitePackage, vitestPackage]) {
    expect(JSON.parse(dependency).engines.node).toContain("22.12.0");
  }
  // Die READMEs nennen dieselben Voraussetzungen.
  const rust = cargo.match(/rust-version = "([\d.]+)"/)![1];
  expect(readme).toContain(`You need Rust ${rust} or newer and Node.js 22.12 or a newer LTS release.`);
  expect(readmeDe).toContain(`Benötigt Rust ab ${rust} und Node.js ab 22.12 oder eine neuere LTS-Version.`);
  expect(text("footVersion")).toContain(`DiskReap ${packageJson.version},`);
  expect(cargo).toContain(`version = "${packageJson.version}"`);
  expect(tauriConf.version).toBe(packageJson.version);

  const major = (name: string) =>
    ({ ...packageJson.dependencies, ...packageJson.devDependencies })[name as "react"].match(/\d+/)![0];
  const stack = [...block(/id="stack"/, "</ul>").matchAll(/<li>(.*?)<\/li>/g)].map((m) => m[1]);
  expect(stack).toEqual([
    `Tauri ${major("@tauri-apps/api")}`,
    "Rust",
    `React ${major("react")}`,
    `TypeScript ${major("typescript")}`,
    `Vite ${major("vite")}`,
    `Tailwind CSS ${major("tailwindcss")}`,
    `Vitest ${major("vitest")}`,
    "three.js",
  ]);
  expect(cargo).toMatch(new RegExp(`^tauri = \\{ version = "${major("@tauri-apps/api")}"`, "m"));
  expect(packageJson.devDependencies).toHaveProperty("three");
});

test("die Stand-Tabelle in den READMEs ist die der Seite", () => {
  const rows = [...block(/id="status"/, "</table>").matchAll(/<th scope="row" data-t="(\w+)">(.*?)<\/th><td data-t="(\w+)">(.*?)<\/td>/g)];
  expect(rows).toHaveLength(11);
  const table = (markdown: string, heading: string) =>
    markdown
      .split(`## ${heading}\n`)[1]
      .split("\n## ")[0]
      .split("\n")
      .filter((line) => line.startsWith("| "))
      .slice(1)
      .map((line) => line.split("|").slice(1, 3).map((cell) => cell.trim()));
  expect(table(readme, "Status")).toEqual(rows.map((row) => [plain(row[2]), plain(row[4])]));
  expect(table(readmeDe, "Stand")).toEqual(rows.map((row) => [german[row[1]], german[row[3]]]));
});

test("genannte Tests, Befehle und Ordner gibt es", () => {
  const named = codes(block(/<ul class="tests"/, "</ul>"));
  expect(named).toHaveLength(5);
  for (const name of named) expect(`${scannerTests}\n${engineTests}`, name).toContain(`fn ${name}()`);

  const commands = codes(block(/data-t="cmdTitle"/, "</dl>")).filter((code) => code.startsWith("make "));
  expect(commands).toHaveLength(6);
  for (const command of commands) expect(makefile, command).toMatch(new RegExp(`^${command.slice(5)}:`, "m"));
  expect(text("cmd5")).toContain(`localhost:${number(siteConfig, /server: \{ port: (\d+)/)}`);
  expect(makefile).toMatch(/^test:.*\n\tnpm test\n\t.*cd src-tauri && cargo test\n\tcd tui && cargo test$/m);
  expect(makefile).toMatch(/^check:.*\n\tnpx tsc --noEmit\n(?:.*\n)*?.*cargo fmt --check(?:.*\n)*?.*cargo clippy/m);

  // Dateien im eigenen Ordner meldet Vite als "./…".
  const paths = Object.keys(import.meta.glob("../*/*")).map((path) => path.replace(/^\.\//, "../site/"));
  const folders = codes(block(/<dl class="defs short"/, "</dl>"));
  expect(folders).toHaveLength(7);
  // docs/ entsteht erst beim Bauen der Seite.
  for (const folder of folders.filter((f) => f !== "docs/")) {
    expect(paths.some((path) => path.startsWith(`../${folder}`)), folder).toBe(true);
  }
});
