"""Bootet das ISO als USB-Stick in QEMU. Wird von qemu-run.sh aufgerufen."""

import glob, hashlib, json, os, shutil, socket, subprocess, sys, time

mode, vga, entry, out = sys.argv[1:5]
name = f"{mode}-{vga}-{entry}"
os.makedirs(out, exist_ok=True)
iso = glob.glob("/src/iso/out/diskreap-*.iso")[0]
disk = f"{out}/{name}.raw"
sock = f"/tmp/{name}.sock"

# Virtuelles Laufwerk mit EFI- und Linux-Partition.
with open(disk, "wb") as f:
    f.truncate(64 * 10**9)
subprocess.run(
    ["sfdisk", "--quiet", disk],
    input="label: gpt\nsize=512M, type=uefi, name=EFI\nsize=40G, type=linux, name=Root\n",
    text=True, check=True,
)

def digest():
    h = hashlib.sha256()
    with open(disk, "rb") as f:
        h.update(f.read(64 * 2**20))
    # Belegte Blöcke: Jeder Schreibzugriff in die leere Datei vergrößert sie.
    return h.hexdigest(), os.stat(disk).st_blocks

before = digest()
cmd = [
    "qemu-system-x86_64", "-machine", "q35", "-m", os.environ.get("MEM", "4096"), "-smp", "2",
    "-display", "none", "-vga", vga, "-qmp", f"unix:{sock},server,nowait",
    "-device", "qemu-xhci", "-device", "usb-tablet", "-nic", "none",
    # Schreibzugriffe auf den Stick landen in einer Wegwerfdatei.
    "-drive", f"if=none,id=stick,format=raw,snapshot=on,file={iso}",
    "-device", "usb-storage,drive=stick,removable=on,bootindex=1",
    "-drive", f"if=none,id=disk,format=raw,file={disk}",
    "-device", "nvme,drive=disk,serial=TEST0001,bootindex=2",
]
if os.path.exists("/dev/kvm"):
    cmd += ["-enable-kvm", "-cpu", "host"]
if mode == "uefi":
    shutil.copy("/usr/share/edk2/x64/OVMF_VARS.4m.fd", f"/tmp/{name}.fd")
    cmd += ["-drive", "if=pflash,format=raw,readonly=on,file=/usr/share/edk2/x64/OVMF_CODE.4m.fd",
            "-drive", f"if=pflash,format=raw,file=/tmp/{name}.fd"]
vm = subprocess.Popen(cmd)

while not os.path.exists(sock):
    time.sleep(0.1)
s = socket.socket(socket.AF_UNIX)
s.connect(sock)
stream = s.makefile("rw")
stream.readline()

def qmp(execute, **arguments):
    stream.write(json.dumps({"execute": execute, "arguments": arguments}) + "\n")
    stream.flush()
    while True:
        answer = json.loads(stream.readline())
        if "error" in answer:
            raise RuntimeError(answer["error"])
        if "return" in answer:
            return answer["return"]

def shot(suffix=""):
    path = f"{out}/{name}{suffix}.png"
    qmp("screendump", filename=path, format="png")
    return path

def key(code):
    qmp("send-key", keys=[{"type": "qcode", "data": code}])

def click(x, y):
    axis = lambda a, v: {"type": "abs", "data": {"axis": a, "value": int(v * 32767)}}
    button = lambda down: {"type": "btn", "data": {"button": "left", "down": down}}
    for events in ([axis("x", x), axis("y", y)], [button(True)], [button(False)]):
        qmp("input-send-event", events=events)
        time.sleep(0.2)

qmp("qmp_capabilities")
start = time.time()
if entry != "1":
    # Erst drücken, wenn das Menü da ist: Vorher würden Tasten die Firmware unterbrechen.
    # Erkennungsmerkmal ist der breite graue Balken auf dem gewählten Eintrag.
    grey = b"\xaa\xaa\xaa" * 100
    while time.time() - start < 30:
        qmp("screendump", filename=f"/tmp/{name}.ppm")
        with open(f"/tmp/{name}.ppm", "rb") as f:
            if mode == "bios" and time.time() - start > 1 or grey in f.read():
                break
        time.sleep(0.2)
    for _ in range(1 if mode == "uefi" else 8):
        key("down")
        time.sleep(0.3)
    key("ret")
wait = int(os.environ.get("WAIT", "40"))
while time.time() - start < wait:
    time.sleep(5)
    shot("-boot")
    if vm.poll() is not None:
        sys.exit("QEMU hat sich vorzeitig beendet")
for i, spot in enumerate(os.environ.get("VISIT", "").split()):
    x, y = map(float, spot.split(","))
    click(x, y)
    time.sleep(3)
    shot(f"-visit{i}")
print("Bild:", shot())

if os.environ.get("CLICK"):  # Position von „Ausschalten“ als Anteil von Breite und Höhe
    x, y = map(float, os.environ["CLICK"].split(","))
    click(x, y)
    try:
        vm.wait(40)
        print("Ausschalten: ok")
    except subprocess.TimeoutExpired:
        shot("-after")
        print("Ausschalten: Rechner läuft noch")
if vm.poll() is None:
    qmp("quit")
    vm.wait()
print("Testlaufwerk unverändert:", digest() == before)
os.remove(disk)
