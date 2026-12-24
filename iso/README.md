# DiskReap Live-ISO

Ein [archiso](https://gitlab.archlinux.org/archlinux/archiso)-Profil,
angelehnt an das offizielle `baseline`-Profil. Auf einem Laptop bootete es
von einem echten USB-Stick, Backup und Restore liefen dort durch. Ein früherer Bau ohne die
Imaging-Engine bootete in QEMU unter UEFI und BIOS.

- `copytoram=y` lädt das Root-Image in den RAM und hängt den Stick danach aus.
- Der Scanner muss den Stick deshalb über `archisosearchuuid` aus `/proc/cmdline`
  erkennen, nicht über Mounts.
- Der Stick muss trotzdem stecken bleiben: Findet der Scanner ihn nicht, sperrt er
  alle Laufwerke.
- `diskreap.service` startet die GUI im Kiosk-Compositor `cage` direkt im Vollbild,
  ohne Login-Abfrage, Desktop oder Shell. Bei einem Absturz startet sie neu, nach regulärem
  Beenden schaltet der Rechner aus.
- `systemd-gpt-auto-generator` ist maskiert (Symlink auf `/dev/null`), damit das
  Live-System keine internen Partitionen automatisch einhängt.
- Die Engine hängt Partitionen nur kurz unter `/mnt/diskreap` ein, zum Suchen von
  Backups schreibgeschützt.
- Ohne Grafikchip zeichnet `cage` per CPU (`WLR_RENDERER=pixman`). Der zweite Eintrag
  im Bootmenü („sichere Grafik“) lässt den Treiber der Grafikkarte ganz weg.
- Die Tastatur ist deutsch belegt, die Sprache lässt sich in der App umschalten.

## Bauen und testen

```sh
make iso     # nach iso/out/, als root; richtet beim ersten Mal eine Arch-Umgebung ein
make qemu    # bootet das ISO als USB-Stick in einer virtuellen Maschine
scripts/qemu-run.sh bios std 2   # BIOS, einfache Grafik, zweiter Menüeintrag
```

Die Arch-Umgebung liegt in `/root/.cache/diskreap-arch` (rund 7 GB) und kann jederzeit
gelöscht werden.

## Auf einen Stick schreiben

Das ISO muss unverändert auf den Stick, also mit balenaEtcher oder mit Rufus im
**DD-Modus**. Sonst passt die Kennung des Sticks nicht, und DiskReap sperrt zur
Sicherheit alle Laufwerke. Secure Boot muss im UEFI ausgeschaltet sein.

Offen:

- Auf weiteren Rechnern mit verschiedenen Grafikkarten testen
- Backup und Restore mit Linux-Dateisystemen auf echten Laufwerken testen
- Tastaturbelegung wählbar machen
- Signatur für Secure Boot
