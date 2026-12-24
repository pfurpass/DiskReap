import { animate, onceVisible } from "./animate";
import type { DriveScene } from "./scene";
import { type Lang, englishExtra, german } from "./texts";

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const $$ = <T extends HTMLElement = HTMLElement>(selector: string) => [...document.querySelectorAll<T>(selector)];
const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
const root = document.documentElement;

/* ---------- Sprache ---------- */

const STORAGE_KEY = "diskreap.lang"; // teilt sich die Demo mit der Seite
const english: Record<string, string> = { ...englishExtra };
// Texte dürfen <code>, <b> und Links enthalten; sie stammen nur aus dieser Seite und aus texts.ts.
for (const el of $$("[data-t]")) english[el.dataset.t!] ??= el.innerHTML;
let lang: Lang = "en";
const t = (key: string) => (lang === "de" ? german : english)[key];

const isLang = (v: string | null): v is Lang => v === "de" || v === "en";
const storage = {
  get(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  },
  set(value: Lang) {
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch {
      // Speicher gesperrt: Die Wahl gilt dann nur für diesen Besuch.
    }
  },
};

function setLang(next: Lang) {
  lang = next;
  storage.set(lang); // die Demo liest sie beim Öffnen
  root.lang = lang;
  document.title = t("title");
  for (const el of $$("[data-t]")) el.innerHTML = t(el.dataset.t!);
  for (const el of $$<HTMLImageElement>("[data-alt]")) el.alt = t(el.dataset.alt!);
  for (const el of $$("[data-label]")) el.setAttribute("aria-label", t(el.dataset.label!));
  for (const el of $$<HTMLImageElement>("[data-shot]")) el.src = `./assets/${el.dataset.shot}-${lang}.webp`;
  for (const el of $$("[data-lang]")) el.setAttribute("aria-pressed", String(el.dataset.lang === lang));
  updateLock();
  updateTour();
}

for (const button of $$("[data-lang]")) {
  button.addEventListener("click", () => {
    setLang(button.dataset.lang as Lang);
  });
}
// Umschalten in der Demo wechselt auch die Seite.
addEventListener("storage", (e) => {
  if (e.key === STORAGE_KEY && isLang(e.newValue)) {
    if (e.newValue !== lang) setLang(e.newValue);
  }
});

/* ---------- Sperre, dieselbe Regel wie in src/views/Restore.tsx ---------- */

const known = $("#known");
const driveList = $("#drives");
const driveItems = $$("#drives li");
const BOOT_STICK = 2;
const IN_USE = 0;
const recognized = () => known.getAttribute("aria-checked") === "true";
const isLocked = (drive: number) => !recognized() || drive === BOOT_STICK || drive === IN_USE;
/** Zuletzt angeklicktes Laufwerk, -1 für die allgemeine Erklärung. */
let tried = -1;
let bay: { sync(): void; write(drive: number): void } | undefined;

function updateLock() {
  driveItems.forEach((li, i) => {
    li.classList.toggle("locked", isLocked(i));
    driveList.classList.toggle(`on-${i}`, tried === i);
    li.querySelector("em")!.textContent = !recognized()
      ? "LOCKED"
      : i === BOOT_STICK
        ? "BOOT/LOCKED"
        : i === IN_USE
          ? t("inUse")
          : t("writable");
  });
  const texts = [t("verdictUsed"), t("verdictFree"), t("verdictBoot")];
  $("#verdict").textContent = !recognized() ? t("verdictUnknown") : (texts[tried] ?? t("verdictKnown"));
  $<HTMLImageElement>(".bay .still").src = `./assets/bay${recognized() ? "" : "-locked"}.webp`;
  bay?.sync();
}
function tryWrite(drive: number) {
  tried = drive;
  updateLock();
  bay?.write(drive);
}
// Ohne Skript wären das tote Knöpfe, deshalb entstehen sie erst hier.
driveItems.forEach((li, i) => {
  const button = document.createElement("button");
  button.type = "button";
  button.append(...li.childNodes);
  button.addEventListener("click", () => {
    touched = true;
    tryWrite(i);
  });
  li.append(button);
});
let touched = false;
known.addEventListener("click", () => {
  touched = true;
  known.setAttribute("aria-checked", String(!recognized()));
  tried = -1;
  updateLock();
  // Zeigt gleich, was die Sperre bewirkt: Auch das freie Laufwerk nimmt nichts mehr an.
  if (!recognized()) setTimeout(() => !recognized() && bay?.write(1), 450);
});

async function setUpBay() {
  const canvas = $<HTMLCanvasElement>("#bay");
  const [{ createDrives }] = await Promise.all([import("./drives"), fontsForLabels()]);
  if (!root.classList.contains("gl")) return;
  const scene = createDrives(canvas);
  const locks = () => driveItems.map((_, i) => isLocked(i));
  scene.setLocks([false, false, false], true);
  const { wake, stop } = animate(canvas, scene, dropGl);
  stops3d.push(stop);
  let started = false;
  bay = {
    sync: () => {
      if (started) scene.setLocks(locks());
      wake();
    },
    write: (drive) => {
      scene.write(drive, isLocked(drive));
      wake();
    },
  };
  canvas.addEventListener("click", (e) => {
    touched = true;
    tryWrite(Math.min(2, Math.floor((e.offsetX / canvas.clientWidth) * 3)));
  });
  onceVisible(
    canvas,
    () => {
      started = true;
      bay!.sync();
      // Einmal vorführen, danach gehört die Szene den Besuchenden.
      [BOOT_STICK, 1].forEach((drive, i) => setTimeout(() => !touched && tryWrite(drive), 900 + i * 3100));
    },
    { threshold: 0.55 },
  );
}

/* ---------- Schriftzug am Ende ---------- */

async function setUpWord() {
  const canvas = $<HTMLCanvasElement>("#word");
  const { createWordmark } = await import("./wordmark");
  if (!root.classList.contains("gl")) return;
  const word = createWordmark(canvas);
  const progress = () => {
    // Fertig, sobald die Seite ganz unten ist, auch auf niedrigen Bildschirmen.
    const { top } = canvas.getBoundingClientRect();
    const left = root.scrollHeight - innerHeight - scrollY;
    const start = innerHeight * 0.85;
    const end = Math.max(innerHeight * 0.3, top - left + 40);
    return clamp((start - top) / Math.max(1, start - end));
  };
  const { wake, stop } = animate(
    canvas,
    { resize: word.resize, dispose: word.dispose, render: (dt) => word.render(dt, progress()) },
    dropGl,
  );
  stops3d.push(stop);
  addEventListener("scroll", wake, { passive: true });
  const point = (e: PointerEvent | MouseEvent) => word.point({ x: e.offsetX, y: e.offsetY });
  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    point(e);
    wake();
  });
  canvas.addEventListener("pointerleave", () => {
    word.point(null);
    wake();
  });
  canvas.addEventListener("click", (e) => {
    point(e);
    word.burst();
    if (!matchMedia("(hover: hover)").matches) word.point(null);
    wake();
  });
}

const fontsForLabels = () =>
  Promise.all([
    document.fonts.load('600 112px "IBM Plex Sans Variable"'),
    document.fonts.load('500 62px "JetBrains Mono Variable"'),
  ]);

/** Beendet die unteren 3D-Szenen und zeigt an ihrer Stelle Bilder. */
const stops3d: (() => void)[] = [];
function dropGl() {
  root.classList.remove("gl");
  bay = undefined;
  for (const stop of stops3d.splice(0)) stop();
}
function setUpLower() {
  const parts: [string, () => Promise<void>][] = [
    [".bay", setUpBay],
    ["#finale", setUpWord],
  ];
  for (const [selector, setUp] of parts) {
    // Erst laden, wenn der Abschnitt näher kommt.
    onceVisible(
      $(selector),
      () => {
        if (!root.classList.contains("gl")) return;
        setUp().catch((error) => {
          console.warn("3D-Ansicht nicht verfügbar, zeige Bilder.", error);
          dropGl();
        });
      },
      { rootMargin: "900px 0px" },
    );
  }
}

/* ---------- 3D-Einstieg ---------- */

const STATIONS = 4;
/** Jede Station hält kurz an, bevor die nächste Bewegung beginnt. Die letzte hat nur die Haltephase. */
const HOLD = 0.28;
const LENGTH = STATIONS - 1 + HOLD * 1.5;

const story = $(".story");
const pin = $("#pin");
const canvas = $<HTMLCanvasElement>("#scene");
const captions = $$(".caption");
const stops = $$("#stops button");

const travel = () => story.offsetHeight - pin.offsetHeight;
const storyTop = () => story.offsetTop - $(".bar").offsetHeight;

function targetStation(): number {
  const raw = clamp((scrollY - storyTop()) / travel()) * LENGTH;
  const step = Math.min(STATIONS - 1, Math.floor(raw));
  return step === STATIONS - 1 ? step : step + clamp((raw - step - HOLD) / (1 - HOLD));
}

/** Platz für das Objekt: rechts neben dem Text, auf schmalen Bildschirmen darunter. */
function freeRegions() {
  const width = pin.clientWidth;
  const narrow = captions[0].offsetWidth > width * 0.6;
  const left = captions[0].parentElement!.offsetLeft + captions[0].offsetWidth;
  const bottom = $(".rail").offsetTop - 20;
  return captions.map((caption) => {
    const text = caption.firstElementChild as HTMLElement;
    return narrow
      ? { left: 16, right: width - 16, top: text.offsetTop + text.offsetHeight + 16, bottom }
      : { left: left + 40, right: width - 28, top: 28, bottom };
  });
}

function startStory(scene: DriveScene) {
  const pointer = { x: 0, y: 0, currentX: 0, currentY: 0 };
  const drag = { x: 0, y: 0, active: -1, lastX: 0, lastY: 0 };
  let current = targetStation();
  // Der Aufbau spielt nur, wenn die Seite oben startet.
  let intro = current > 0.01 ? 1 : 0;
  let last = 0;
  let frame = 0;
  let visible = true;
  let stopped = false;
  let maxPixelRatio = 2;
  let slowFrames = 0;

  function wake() {
    if (frame || !visible || stopped) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function tick(now: number) {
    frame = 0;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    // Zu langsam für volle Auflösung: einmalig herunterschalten.
    slowFrames = dt > 0.03 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
    if (slowFrames > 24 && maxPixelRatio > 1) {
      maxPixelRatio = 1;
      resize();
    }
    const target = targetStation();
    if (current !== target && drag.active < 0) {
      // Beim Weiterscrollen dreht sich das Objekt zurück, damit es den Text nicht verdeckt.
      drag.x *= Math.exp(-dt * 4);
      drag.y *= Math.exp(-dt * 4);
    }
    current += (target - current) * (1 - Math.exp(-dt * 7));
    if (Math.abs(target - current) < 0.0005) current = target;
    pointer.currentX += (pointer.x - pointer.currentX) * (1 - Math.exp(-dt * 5));
    pointer.currentY += (pointer.y - pointer.currentY) * (1 - Math.exp(-dt * 5));
    // Wer sofort scrollt, soll nicht vor einem leeren Laufwerk stehen.
    intro = Math.min(1, Math.max(intro + dt / 1.6, current * 5));
    scene.render({
      station: current,
      intro,
      turnX: drag.x + pointer.currentX * 0.09,
      turnY: drag.y + pointer.currentY * 0.05,
    });
    canvas.classList.add("ready");
    const settled =
      current === target &&
      intro === 1 &&
      Math.abs(pointer.x - pointer.currentX) + Math.abs(pointer.y - pointer.currentY) < 0.002;
    if (!settled && visible) frame = requestAnimationFrame(tick);
  }

  function resize() {
    scene.resize({
      width: pin.clientWidth,
      height: pin.clientHeight,
      regions: freeRegions(),
      pixelRatio: Math.min(devicePixelRatio, maxPixelRatio),
    });
    wake();
  }

  const events = new AbortController();
  const options = { signal: events.signal, passive: true };
  addEventListener("scroll", wake, options);
  if (matchMedia("(hover: hover)").matches) {
    pin.addEventListener(
      "pointermove",
      (e) => {
        pointer.x = (e.clientX / innerWidth) * -2 + 1;
        pointer.y = (e.clientY / innerHeight) * 2 - 1;
        wake();
      },
      options,
    );
  }
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      canvas.setPointerCapture(e.pointerId);
      Object.assign(drag, { active: e.pointerId, lastX: e.clientX, lastY: e.clientY });
    },
    options,
  );
  canvas.addEventListener(
    "pointermove",
    (e) => {
      if (drag.active !== e.pointerId) return;
      drag.x = clamp(drag.x - (e.clientX - drag.lastX) * 0.005, -1.4, 1.4);
      drag.y = clamp(drag.y + (e.clientY - drag.lastY) * 0.004, -0.5, 0.6);
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      wake();
    },
    options,
  );
  const release = () => (drag.active = -1);
  canvas.addEventListener("pointerup", release, options);
  canvas.addEventListener("pointercancel", release, options);

  const resizing = new ResizeObserver(resize);
  resizing.observe(pin);
  // Auf schmalen Bildschirmen hängt der freie Platz von der Textlänge ab, also auch von der Sprache.
  for (const c of captions) resizing.observe(c.firstElementChild!);
  const watching = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  });
  watching.observe(pin);
  resize();

  return () => {
    stopped = true;
    cancelAnimationFrame(frame);
    events.abort();
    resizing.disconnect();
    watching.disconnect();
    scene.dispose();
  };
}

function updateCaptions() {
  if (!root.classList.contains("scrolly")) return;
  const at = targetStation();
  const active = Math.round(at);
  captions.forEach((c, i) => {
    c.classList.toggle("on", i === active);
    c.classList.toggle("past", i < active);
  });
  stops.forEach((b, i) => {
    b.style.setProperty("--done", String(clamp(at - i + 1)));
    if (i === active) b.setAttribute("aria-current", "step");
    else b.removeAttribute("aria-current");
  });
}

/** Ohne 3D: Alle Stationen erscheinen untereinander mit vorgerenderten Bildern. */
function showStatic() {
  root.classList.remove("scrolly");
}

const motion = matchMedia("(prefers-reduced-motion: no-preference) and (min-height: 600px)");
let stopStory: (() => void) | undefined;
async function setUpStory() {
  if (!root.classList.contains("scrolly")) return;
  updateCaptions();
  try {
    const [{ createScene }] = await Promise.all([
      import("./scene"),
      // Die Schriften werden auf den Chip gezeichnet.
      fontsForLabels(),
    ]);
    if (!motion.matches) return showStatic();
    stopStory = startStory(createScene(canvas));
    canvas.addEventListener("webglcontextlost", () => {
      stopStory?.();
      showStatic();
    });
  } catch (error) {
    console.warn("3D-Ansicht nicht verfügbar, zeige Bilder.", error);
    showStatic();
  }
}
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
reduced.addEventListener("change", () => {
  if (!reduced.matches) return;
  root.classList.remove("motion");
  finishTyping?.();
  dropGl();
});
motion.addEventListener("change", () => {
  if (motion.matches) return;
  stopStory?.();
  stopStory = undefined;
  showStatic();
});
addEventListener("scroll", updateCaptions, { passive: true });
addEventListener("resize", updateCaptions);
stops.forEach((button, i) =>
  button.addEventListener("click", () => {
    scrollTo({ top: storyTop() + ((i + HOLD / 2) / LENGTH) * travel() });
  }),
);
// Tastaturfokus in einem ausgeblendeten Text holt diesen zurück ins Bild.
captions[0].addEventListener("focusin", () => {
  if (root.classList.contains("scrolly") && !captions[0].classList.contains("on")) scrollTo({ top: storyTop() });
});

/* ---------- Demo ---------- */

const monitor = $("#monitor");
const screen = $("#screen");
const bootMenu = $("#bootmenu");
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

new ResizeObserver(() => screen.style.setProperty("--scale", String(screen.clientWidth / 1280))).observe(screen);

function updateTilt() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return screen.style.removeProperty("--tilt");
  // Der Monitor richtet sich auf, während er ins Bild kommt.
  const { top } = monitor.getBoundingClientRect();
  screen.style.setProperty("--tilt", clamp((top / innerHeight - 0.3) / 0.65).toFixed(4));
}
addEventListener("scroll", updateTilt, { passive: true });
addEventListener("resize", updateTilt);
updateTilt();

let booting = false;
async function boot() {
  if (booting) return;
  booting = true;
  screen.querySelector("iframe")?.remove();
  $("#reboot").hidden = true;

  // Die App lädt schon, während das Bootmenü zählt.
  const frame = document.createElement("iframe");
  frame.title = t("demoTitle");
  const loaded = new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
  frame.src = "./demo/";
  frame.inert = true;
  screen.append(frame);

  monitor.dataset.state = "menu";
  // Den ganzen Monitor mittig unter die Kopfzeile holen.
  const { top, height } = monitor.getBoundingClientRect();
  const bar = $(".bar").offsetHeight;
  scrollTo({ top: scrollY + top - bar - Math.max(12, (innerHeight - bar - height) / 2) });
  bootMenu.hidden = false;
  const skip = $("#skip-boot");
  skip.focus({ preventScroll: true });
  let skipped = false;
  const skipping = new Promise<void>((resolve) =>
    skip.addEventListener("click", () => ((skipped = true), resolve()), { once: true }),
  );
  for (let n = 3; n > 0 && !skipped; n--) {
    $("#countdown").textContent = t("countdown").replace("{n}", String(n));
    await Promise.race([wait(1000), skipping]);
  }
  bootMenu.hidden = true;
  monitor.dataset.state = "dark";
  await Promise.all([loaded, wait(600)]);
  monitor.dataset.state = "on";
  frame.inert = false;
  if (frame.contentWindow && document.activeElement === document.body) frame.focus({ preventScroll: true });
  $("#reboot").hidden = false;
  booting = false;
}
$("#boot").addEventListener("click", boot);
$("#reboot").addEventListener("click", boot);

/* ---------- Bewegung beim Scrollen ---------- */

const updateRead = () =>
  root.style.setProperty("--read", `${((scrollY / Math.max(1, root.scrollHeight - innerHeight)) * 100).toFixed(2)}%`);
addEventListener("scroll", updateRead, { passive: true });
addEventListener("resize", updateRead);
updateRead();

$$("tr").forEach((row, i) => row.style.setProperty("--row", String(i)));
// Gestaffelte Übergänge: Jedes Kind kennt seine Nummer.
const staggered = $$(".cards, .rulelist, .tests, .gaps, .pipe, .boot, .next, .more");
for (const list of staggered) {
  [...list.children].forEach((child, i) => (child as HTMLElement).style.setProperty("--i", String(i)));
}
if (!reduced.matches) {
  root.classList.add("motion");
  for (const el of $$("main > section:not(.story) h2")) {
    el.dataset.wipe = "";
    // Den Rahmen beobachten: Die Überschrift selbst ist noch abgeschnitten und gälte nie als sichtbar.
    onceVisible(el.parentElement!, () => el.classList.add("seen"), { rootMargin: "0px 0px -20% 0px" });
  }
  onceVisible($("tbody"), () => $("tbody").classList.add("seen"), { threshold: 0.2 });
  for (const el of [...staggered, ...$$(".flow, .manifest")]) {
    onceVisible(el, () => el.classList.add("seen"), { rootMargin: "0px 0px -18% 0px" });
  }
}

/** Neigt ein Element dem Mauszeiger entgegen. Die Lage steht als --px und --py im Stil, je von -1 bis 1. */
function tilt(area: HTMLElement) {
  area.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || reduced.matches) return;
    const box = area.getBoundingClientRect();
    area.style.setProperty("--px", (((e.clientX - box.left) / box.width) * 2 - 1).toFixed(3));
    area.style.setProperty("--py", (((e.clientY - box.top) / box.height) * 2 - 1).toFixed(3));
  });
  area.addEventListener("pointerleave", () => {
    area.style.removeProperty("--px");
    area.style.removeProperty("--py");
  });
}

/* ---------- Wofür: kleine Szenen aus Zellen ---------- */

$$(".card").forEach((card, i) => {
  const pict = card.querySelector<HTMLElement>(".pict")!;
  const play = () => {
    // Die Klasse kurz entfernen, damit die Animation von vorn beginnt.
    pict.classList.remove("play");
    void pict.offsetWidth;
    pict.classList.add("play");
  };
  onceVisible(card, () => setTimeout(play, 500 + i * 500), { rootMargin: "0px 0px -18% 0px" });
  card.addEventListener("pointerenter", (e) => {
    if (e.pointerType === "mouse") play();
  });
  tilt(card);
});

/* ---------- Rundgang ---------- */

const tour = $("#tour-tabs");
const steps = $$("#tour-tabs .panel-step");
const tabList = document.createElement("div");
const tabs: HTMLButtonElement[] = [];
const playPause = document.createElement("button");
/** Von selbst weiterblättern nur mit Maus und genug Platz, nie bei reduzierter Bewegung. */
const canAuto = matchMedia("(hover: hover) and (min-width: 48.0625rem) and (prefers-reduced-motion: no-preference)");
let step = 0;
let auto = false;
let chosen = false;

function showStep(next: number) {
  step = next;
  steps.forEach((panel, i) => {
    const on = i === next;
    panel.classList.toggle("on", on);
    panel.classList.toggle("before", i < next);
    // Ganz hinten ist ein Bild kaum noch zu sehen und soll keine Klicks abfangen.
    panel.classList.toggle("far", i - next > 2);
    panel.style.setProperty("--d", String(Math.max(0, i - next)));
    // Die übrigen Bildschirmfotos bleiben als Stapel sichtbar, gehören aber nicht zum Inhalt.
    if (on) {
      panel.removeAttribute("aria-hidden");
      panel.tabIndex = 0;
    } else {
      panel.setAttribute("aria-hidden", "true");
      panel.removeAttribute("tabindex");
    }
    tabs[i].setAttribute("aria-selected", String(on));
    tabs[i].tabIndex = on ? 0 : -1;
  });
  // Auf schmalen Bildschirmen ist die Leiste breiter als der Bildschirm.
  if (tabList.scrollWidth > tabList.clientWidth) {
    const tab = tabs[next];
    tabList.scrollTo({ left: tab.offsetLeft - (tabList.clientWidth - tab.offsetWidth) / 2 });
  }
}
function setAuto(on: boolean) {
  auto = on;
  tour.classList.toggle("auto", on);
  updateTour();
}
function updateTour() {
  playPause.setAttribute("aria-label", auto ? t("pause") : t("play"));
}
function choose(next: number) {
  chosen = true;
  setAuto(false);
  showStep(next);
}

function setUpTour() {
  const bar = document.createElement("div");
  bar.className = "tabbar";
  tabList.setAttribute("role", "tablist");
  tabList.dataset.label = "tourLabel";
  steps.forEach((panel, i) => {
    const name = panel.querySelector<HTMLElement>("h3 [data-t]")!;
    const tab = document.createElement("button");
    tab.type = "button";
    tab.id = `tour-tab-${i}`;
    tab.setAttribute("role", "tab");
    panel.id = `tour-step-${i}`;
    tab.setAttribute("aria-controls", panel.id);
    const number = document.createElement("span");
    number.className = "n";
    number.setAttribute("aria-hidden", "true");
    number.textContent = `0${i + 1}`;
    const label = document.createElement("span");
    label.dataset.t = name.dataset.t;
    label.textContent = name.textContent;
    tab.append(number, label);
    tab.addEventListener("click", () => choose(i));
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    // Ein Klick auf ein Bild weiter hinten im Stapel holt es nach vorn.
    panel.querySelector(".shot")!.addEventListener("click", () => {
      if (i !== step) choose(i);
    });
    tabs.push(tab);
    tabList.append(tab);
  });
  tabList.addEventListener("keydown", (e) => {
    const moves: Record<string, number> = { ArrowRight: step + 1, ArrowLeft: step - 1, Home: 0, End: tabs.length - 1 };
    if (!(e.key in moves)) return;
    e.preventDefault();
    choose((moves[e.key] + tabs.length) % tabs.length);
    tabs[step].focus();
  });
  // Läuft der Balken der aktiven Ansicht aus, kommt die nächste. Nach einer Runde ist Schluss.
  tabList.addEventListener("animationend", (e) => {
    if (!auto || e.animationName !== "tab-fill") return;
    const next = (step + 1) % tabs.length;
    if (next === 0) setAuto(false);
    showStep(next);
  });
  playPause.type = "button";
  playPause.className = "playpause";
  playPause.addEventListener("click", () => {
    chosen = true;
    setAuto(!auto);
  });
  bar.append(tabList, playPause);
  tour.prepend(bar);
  showStep(0);
  tilt($(".panels"));

  const sync = () => {
    tour.classList.toggle("can-auto", canAuto.matches);
    if (!canAuto.matches) setAuto(false);
  };
  canAuto.addEventListener("change", sync);
  sync();
  // Außerhalb des Bildes steht die Uhr.
  new IntersectionObserver(([entry]) => tour.classList.toggle("away", !entry.isIntersecting)).observe(tour);
  onceVisible(
    tour,
    () => {
      if (canAuto.matches && !chosen) setAuto(true);
    },
    { threshold: 0.45 },
  );
}
setUpTour();

/* ---------- Technik: Welche Spalte wofür ---------- */

const cmd = $("#cmd");
const cmdParts = $$("#cmd [data-g]");
let cmdTimer = 0;
function highlight(group?: string) {
  cmd.classList.toggle("focus", group !== undefined);
  for (const el of cmdParts) el.classList.toggle("hot", el.dataset.g === group);
}
for (const el of cmdParts) {
  el.addEventListener("pointerenter", () => {
    clearTimeout(cmdTimer);
    highlight(el.dataset.g);
  });
  el.addEventListener("pointerleave", () => highlight());
}
if (!reduced.matches) {
  // Einmal alle Gruppen der Reihe nach zeigen.
  const groups = [...new Set(cmdParts.map((el) => el.dataset.g!))];
  onceVisible(
    cmd,
    () => {
      let i = 0;
      const next = () => {
        highlight(groups[i++]);
        if (i <= groups.length) cmdTimer = window.setTimeout(next, 420);
      };
      cmdTimer = window.setTimeout(next, 500);
    },
    { threshold: 0.5 },
  );
}

/* ---------- Kopfzeile: Menü und aktueller Abschnitt ---------- */

const bar = $(".bar");
const menu = $("#menu");
function setMenu(open: boolean) {
  bar.classList.toggle("open", open);
  menu.setAttribute("aria-expanded", String(open));
}
menu.addEventListener("click", () => setMenu(!bar.classList.contains("open")));
$("#nav-links").addEventListener("click", (e) => {
  if ((e.target as Element).closest("a")) setMenu(false);
});
document.addEventListener("click", (e) => {
  if (!bar.contains(e.target as Node)) setMenu(false);
});
addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !bar.classList.contains("open")) return;
  setMenu(false);
  menu.focus();
});

const sections = $$("main > section[id]");
const navLinks = $$<HTMLAnchorElement>("#nav-links a[href^='#']");
const inBand = new Set<Element>();
// Ein schmales Band knapp über der Bildschirmmitte: Der Abschnitt darin gilt als der aktuelle.
const spy = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) inBand.add(entry.target);
      else inBand.delete(entry.target);
    }
    const current = sections.filter((section) => inBand.has(section)).pop();
    const id = current && (current.dataset.nav ?? current.id);
    for (const a of navLinks) {
      if (a.hash === `#${id}`) a.setAttribute("aria-current", "location");
      else a.removeAttribute("aria-current");
    }
  },
  { rootMargin: "-40% 0px -55% 0px" },
);
for (const section of sections) spy.observe(section);

/* ---------- Bauen ---------- */

const panels = $$("[data-panel]");
function showPanel(os: string) {
  panels.forEach((p) => (p.hidden = p.dataset.panel !== os));
  $$("[data-os]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.os === os)));
}
$$("[data-os]").forEach((b) =>
  b.addEventListener("click", () => {
    finishTyping?.();
    showPanel(b.dataset.os!);
  }),
);
showPanel("debian");

let copyTimer = 0;
$("#copy").addEventListener("click", async () => {
  const button = $("#copy");
  let key = "copied";
  try {
    await navigator.clipboard.writeText(panels.find((p) => !p.hidden)!.textContent!);
  } catch {
    key = "copyFailed";
  }
  button.textContent = t(key);
  clearTimeout(copyTimer);
  copyTimer = window.setTimeout(() => (button.textContent = t("copy")), 2000);
});

// Auf github.io lässt sich die Repository-Adresse aus der URL ableiten.
const owner = location.hostname.match(/^([\w-]+)\.github\.io$/)?.[1];
const repo = location.pathname.split("/")[1];
if (owner && repo) {
  const url = `https://github.com/${owner}/${repo}`;
  for (const a of $$<HTMLAnchorElement>("[data-repo]")) {
    a.href = a.dataset.repo ? `${url}/${a.dataset.repo}` : url;
    a.hidden = false;
  }
  for (const panel of panels) {
    const text = panel.querySelector("code")!.lastChild!;
    text.textContent = text.textContent!.replace("cd diskreap", `git clone ${url}.git\ncd ${repo}`);
  }
}

/** Zeigt sofort alles, was noch getippt würde. */
let finishTyping: (() => void) | undefined;
/** Deckt den fertigen Text Zeichen für Zeichen auf. Er bleibt dabei markier- und kopierbar. */
function typeCommands() {
  const workshop = $("#workshop");
  const code = panels[0].querySelector("code")!;
  const lines = code.textContent!.split("\n");
  const caret = document.createElement("span");
  caret.className = "caret";
  caret.setAttribute("aria-hidden", "true");
  panels[0].append(caret);
  const total = lines.reduce((sum, line) => sum + line.length + 6, 0);
  const show = (typed: number) => {
    let rest = typed;
    let row = 0;
    while (row < lines.length - 1 && rest >= lines[row].length + 6) rest -= lines[row++].length + 6;
    const column = Math.min(lines[row].length, Math.max(0, Math.floor(rest)));
    const lineHeight = code.offsetHeight / lines.length;
    const [y1, y2] = [row * lineHeight, (row + 1) * lineHeight];
    code.style.clipPath = `polygon(0 0, 100% 0, 100% ${y1}px, ${column}ch ${y1}px, ${column}ch ${y2}px, 0 ${y2}px)`;
    caret.style.left = `calc(${code.offsetLeft}px + ${column}ch)`;
    caret.style.top = `calc(${code.offsetTop + y1}px + 0.2em)`;
  };
  let frame = 0;
  finishTyping = () => {
    finishTyping = undefined;
    cancelAnimationFrame(frame);
    code.style.clipPath = "";
    caret.classList.add("idle");
    workshop.classList.add("opened");
  };
  show(0);
  onceVisible(
    panels[0], // nicht `code`, das ist noch abgeschnitten
    () => {
      if (!finishTyping) return;
      const start = performance.now();
      const tick = (now: number) => {
        const typed = ((now - start) / 2600) * total;
        if (typed >= total) return finishTyping?.();
        show(typed);
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    },
    { threshold: 0.5 },
  );
}
if (!reduced.matches) typeCommands();

/* ---------- Start ---------- */

const wanted = [new URLSearchParams(location.search).get("lang"), storage.get()].find(isLang);
setLang(wanted ?? (navigator.language.toLowerCase().startsWith("de") ? "de" : "en"));
void setUpStory();
if (root.classList.contains("gl")) setUpLower();
