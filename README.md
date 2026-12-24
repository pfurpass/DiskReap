<p align="right"><b>English</b> | <a href="README.de.md">Deutsch</a></p>

# DiskReap

Bare-metal backup and restore for Linux, straight from a USB stick. Built with Tauri v2,
Rust, React and Tailwind CSS.

**[Project page with a browser demo](https://pfurpass.github.io/DiskReap/)** | **[Download the ISO](https://github.com/pfurpass/DiskReap/releases)**

![Three DiskReap windows stacked in 3D with the dashboard in front](.github/assets/hero-en.png)

> [!IMPORTANT]
> **Early preview.** Backup and restore have worked on one laptop with a Windows drive so far.
> Other hardware and Linux file systems are untested. Keep a second backup of anything you
> need. **A restore overwrites the whole target drive.**

DiskReap runs from a live stick based on Arch Linux that boots straight into the app, with
no login prompt and no shell. Real jobs only run there. On an installed system, backup,
check and restore are simulations, and nothing is written to your drives.

## Every drive at a glance

Partitions are drawn to scale, with size, usage, UUID and mount point. The animation
shows the process with sample data. One cube is one gigabyte: of 1,000, only the
426 in use are read, packed into an image of 231 and written back.

![Animated 3D drive: the cubes holding data lift off, merge into one image and return to a new drive](.github/assets/drive-3d.webp)

Drives appear and disappear in the app as you plug them in and out. The stick DiskReap runs
from stays locked. If the live system can't identify it, every
drive is locked.

## Back up in three steps

![The steps of the backup wizard side by side in 3D](.github/assets/flow-en.png)

| Pick a target | Follow the job |
|---|---|
| ![Target selection](.github/assets/screens/target-en.png) | ![Running backup with live log](.github/assets/screens/progress-en.png) |

| Restore | Dashboard |
|---|---|
| ![Restore view](.github/assets/screens/restore-en.png) | ![Dashboard](.github/assets/screens/dashboard-en.png) |

The interface is available in English and German. The switch is at the bottom of the
sidebar, and the first start follows your system language.

## Use it from a USB stick

1. Download the ISO from the [releases](https://github.com/pfurpass/DiskReap/releases), or build it with `make iso`.
2. Write it unchanged to a stick of 2 GB or more, with balenaEtcher or with Rufus in **DD mode**.
   This erases the stick.
3. Switch off Secure Boot and boot from the stick. It has to stay plugged in.
4. For a backup, connect a second drive. An image is written to a partition on it, in the
   folder `DiskReap`, and existing files stay.

If the wizard marks a drive as slowly connected, it runs at USB 2 speed. Another port or cable
often helps.

## Status

| What | Where it stands |
|---|---|
| Desktop app in German and English | Works |
| Reading drives and partitions with lsblk | Works, tested on one laptop |
| Browser demo with the real interface | Works |
| Lock for the boot stick | Works, tested on one laptop |
| Temperature from the kernel's sensors | Written, not tested yet |
| Backup, check and restore | Works, tested on one laptop |
| Backup options in the wizard | Works, tested on one laptop |
| Live image on Arch Linux | Works, tested on one laptop |
| Manifest and write guard for the engine | Works, tested on one laptop |
| Imaging with partclone, zstd and sfdisk | Works, tested on one laptop |
| SMART health checks | Planned |
| A finished ISO to download | Available, early preview |

## Set up

Ubuntu / Debian, including WSL2:

```sh
sudo apt update
sudo apt install -y build-essential curl wget file libwebkit2gtk-4.1-dev \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev \
  cargo rustc nodejs npm
```

Arch Linux (untested):

```sh
sudo pacman -Syu --needed base-devel curl wget file openssl webkit2gtk-4.1 \
  appmenu-gtk-module libappindicator-gtk3 librsvg xdotool rust nodejs npm
```

You need Rust 1.92 or newer and Node.js 22.12 or a newer LTS release. If your distribution
ships older versions, get them from <https://rustup.rs> and <https://nodejs.org>.

## Run

```sh
make dev     # development with hot reload
make run     # build and start the release version
make test    # all tests: frontend, backend, tui
make check   # types, rustfmt, clippy
make site-preview   # project page with browser demo on http://localhost:8080
make tui     # the earlier terminal skeleton
make iso     # live ISO in iso/out/ (as root, sets up an Arch environment of about 7 GB)
make qemu    # boot the ISO in a virtual machine
```

On WSL2 the window opens through WSLg.

## Real drives and sample data

`get_disks` reads `lsblk`. If that fails or no drive has partitions, which is typical for
WSL, the app shows sample data and says so in the sidebar.

- `DISKREAP_MOCK=1` forces sample data, `DISKREAP_MOCK=0` turns it off.
- On the live stick, sample data is never shown automatically.

## Layout

```
src/                 React frontend
  views/             dashboard, backup, restore, logs
  components/        partition bars, drives, progress, log drawer
  lib/               types, translations, formatting, engine access, simulation
src-tauri/src/       Rust backend
  models.rs          data types for the frontend
  scanner.rs         lsblk, boot stick lock, fallback to sample data
  commands.rs        the Tauri commands
  watch.rs           notices drives being connected and disconnected
  engine/            backup, check and restore with partclone, zstd, age and sfdisk
tui/                 earlier terminal skeleton with stubs, no longer developed
iso/                 archiso profile of the live stick (notes in iso/README.md, in German)
site/                project page with 3D scenes and browser demo
docs/                built project page for GitHub Pages
scripts/             tests, ISO build and the boot test in QEMU
```

## Project page

The page contains the real interface as a demo with sample data. It also has a tour of the
app, the rules that keep drives safe, what the app does on your computer, how
the imaging engine and the live stick work, the current status and answers to common questions.

Its source is in `site/`. `make site` builds it into `docs/`, so don't edit files there.

GitHub Pages serves `docs/` from the `main` branch.

## Licence

DiskReap is licensed under the [GNU General Public License, version 3](LICENSE).
