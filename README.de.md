<p align="right"><a href="README.md">English</a> | <b>Deutsch</b></p>

# DiskReap

Bare-Metal-Backup und -Restore für Linux, direkt vom USB-Stick. Gebaut mit Tauri v2,
Rust, React und Tailwind CSS.

**[Projektseite mit Demo im Browser](https://pfurpass.github.io/DiskReap/)** | **[ISO herunterladen](https://github.com/pfurpass/DiskReap/releases)**

![Drei DiskReap-Fenster räumlich hintereinander, vorne das Dashboard](.github/assets/hero-de.png)

> [!IMPORTANT]
> **Frühe Vorschau.** Backup und Restore haben bisher auf einem Laptop mit einem
> Windows-Laufwerk geklappt. Andere Hardware und Linux-Dateisysteme sind ungetestet. Behalte
> von allem Wichtigen ein zweites Backup. **Ein Restore überschreibt das ganze Ziel-Laufwerk.**

DiskReap läuft von einem Live-Stick auf Basis von Arch Linux, der direkt in die App bootet,
ohne Login-Abfrage und ohne Shell. Nur dort gibt es echte Vorgänge. Auf einem installierten
System sind Backup, Prüfung und Restore Simulationen, auf Laufwerke wird nichts geschrieben.

## Laufwerke auf einen Blick

Jede Partition erscheint maßstabsgetreu mit Größe, Belegung, UUID und Mountpoint. Die
Animation zeigt den Ablauf mit Beispieldaten. Ein Würfel ist ein Gigabyte: Von
1.000 werden nur die 426 belegten gelesen, in ein Image aus 231 gepackt und zurückgeschrieben.

![Animiertes 3D-Laufwerk: Die belegten Würfel heben ab, werden zu einem Image und landen auf einem neuen Laufwerk](.github/assets/drive-3d.webp)

Laufwerke erscheinen und verschwinden in der App, sobald du sie an- oder absteckst. Der
Stick, von dem DiskReap läuft, bleibt gesperrt. Kann das Live-System ihn nicht
eindeutig erkennen, sind alle Laufwerke gesperrt.

## Backup in drei Schritten

![Die Schritte des Backup-Wizards räumlich nebeneinander](.github/assets/flow-de.png)

| Ziel wählen | Fortschritt verfolgen |
|---|---|
| ![Zielauswahl](.github/assets/screens/target-de.png) | ![Laufendes Backup mit Live-Log](.github/assets/screens/progress-de.png) |

| Restore | Dashboard |
|---|---|
| ![Restore-Ansicht](.github/assets/screens/restore-de.png) | ![Dashboard](.github/assets/screens/dashboard-de.png) |

Die Oberfläche gibt es auf Deutsch und Englisch. Der Umschalter sitzt unten in der
Seitenleiste, die Startsprache folgt dem System.

## Vom USB-Stick benutzen

1. Das ISO unter [Releases](https://github.com/pfurpass/DiskReap/releases) herunterladen oder mit `make iso` selbst bauen.
2. Unverändert auf einen Stick ab 2 GB schreiben, mit balenaEtcher oder mit Rufus im
   **DD-Modus**. Der Stick wird dabei gelöscht.
3. Secure Boot ausschalten und vom Stick booten. Er muss stecken bleiben.
4. Für ein Backup ein zweites Laufwerk anschließen. Das Image kommt dort auf eine Partition, in
   den Ordner `DiskReap`, vorhandene Dateien bleiben.

Markiert der Assistent ein Laufwerk als langsam verbunden, läuft es nur mit USB-2-Tempo. Oft
hilft ein anderer Anschluss oder ein anderes Kabel.

## Stand

| Was | Wo es steht |
|---|---|
| Desktop-App auf Deutsch und Englisch | Funktioniert |
| Laufwerke und Partitionen mit lsblk lesen | Funktioniert, auf einem Laptop getestet |
| Browser-Demo mit der echten Oberfläche | Funktioniert |
| Sperre für den Boot-Stick | Funktioniert, auf einem Laptop getestet |
| Temperatur aus den Sensoren des Kernels | Geschrieben, noch nicht getestet |
| Backup, Prüfung und Restore | Funktioniert, auf einem Laptop getestet |
| Backup-Optionen im Assistenten | Funktioniert, auf einem Laptop getestet |
| Live-Image auf Basis von Arch Linux | Funktioniert, auf einem Laptop getestet |
| Manifest und Schreibschutz für die Engine | Funktioniert, auf einem Laptop getestet |
| Imaging mit partclone, zstd und sfdisk | Funktioniert, auf einem Laptop getestet |
| SMART-Prüfung der Laufwerke | Geplant |
| Ein fertiges ISO zum Herunterladen | Verfügbar, frühe Vorschau |

## Einrichten

Ubuntu / Debian (auch WSL2):

```sh
sudo apt update
sudo apt install -y build-essential curl wget file libwebkit2gtk-4.1-dev \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev \
  cargo rustc nodejs npm
```

Arch Linux (nicht getestet):

```sh
sudo pacman -Syu --needed base-devel curl wget file openssl webkit2gtk-4.1 \
  appmenu-gtk-module libappindicator-gtk3 librsvg xdotool rust nodejs npm
```

Benötigt Rust ab 1.92 und Node.js ab 22.12 oder eine neuere LTS-Version. Falls die
Distribution ältere Versionen liefert: Rust über <https://rustup.rs>, Node.js über
<https://nodejs.org>.

## Starten

```sh
make dev     # Entwicklung mit Hot-Reload
make run     # Release bauen und starten
make test    # alle Tests: Frontend, Backend, tui
make check   # Typen, rustfmt, clippy
make site-preview   # Projektseite mit Browser-Demo auf http://localhost:8080
make tui     # das frühere Terminal-Grundgerüst
make iso     # Live-ISO in iso/out/ (als root, richtet eine Arch-Umgebung mit rund 7 GB ein)
make qemu    # das ISO in einer virtuellen Maschine booten
```

Das Fenster öffnet sich unter WSL2 über WSLg.

## Echte Daten und Beispieldaten

`get_disks` liest `lsblk`. Schlägt das fehl oder hat kein Laufwerk Partitionen (typisch
für WSL), zeigt die App Beispieldaten und kennzeichnet sie in der Seitenleiste.

- `DISKREAP_MOCK=1` erzwingt Beispieldaten, `DISKREAP_MOCK=0` schaltet sie ab.
- Auf dem Live-Stick gibt es nie automatisch Beispieldaten.

## Aufbau

```
src/                 React-Frontend
  views/             Dashboard, Backup, Restore, Logs
  components/        Partitionsbalken, Laufwerke, Fortschritt, Log-Leiste
  lib/               Typen, Übersetzungen, Formatierung, Zugriff auf die Engine, Simulation
src-tauri/src/       Rust-Backend
  models.rs          Datentypen für das Frontend
  scanner.rs         lsblk, Sperre für den Boot-Stick, Ausweichen auf Beispieldaten
  commands.rs        die Tauri-Befehle
  watch.rs           bemerkt das An- und Abstecken von Laufwerken
  engine/            Backup, Prüfung und Restore mit partclone, zstd, age und sfdisk
tui/                 früheres Terminal-Grundgerüst mit Platzhaltern, wird nicht weiterentwickelt
iso/                 archiso-Profil des Live-Sticks (Notizen in iso/README.md)
site/                Projektseite mit 3D-Szenen und Browser-Demo
docs/                fertig gebaute Projektseite für GitHub Pages
scripts/             Tests, ISO-Bau und Boot-Test in QEMU
```

## Projektseite

Auf der Seite läuft die echte Oberfläche als Demo mit Beispieldaten. Dazu kommen ein
Rundgang durch die App, die Regeln zum Schutz der Laufwerke, was die App auf deinem
Rechner tut, wie Imaging-Engine und Live-Stick arbeiten, der aktuelle Stand und
Antworten auf häufige Fragen.

Der Quelltext liegt in `site/`. `make site` baut ihn nach `docs/`, Dateien dort also nicht
von Hand ändern.

GitHub Pages zeigt den Ordner `docs/` aus dem Branch `main`.

## Lizenz

DiskReap steht unter der [GNU General Public License, Version 3](LICENSE).
