export interface Stage {
  resize(width: number, height: number, pixelRatio: number): void;
  /** Meldet, ob noch etwas in Bewegung ist. */
  render(dt: number): boolean;
  dispose(): void;
}

/** Zeichnet nur, solange die Szene sichtbar ist und sich etwas bewegt. */
export function animate(canvas: HTMLCanvasElement, stage: Stage, onLost: () => void) {
  let frame = 0;
  let last = 0;
  let visible = false;
  let stopped = false;
  let maxPixelRatio = 2;
  let slowFrames = 0;

  const resize = () => {
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    stage.resize(canvas.clientWidth, canvas.clientHeight, Math.min(devicePixelRatio, maxPixelRatio));
    wake();
  };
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
    const moving = stage.render(dt);
    canvas.classList.add("ready");
    if (moving && visible && !frame) frame = requestAnimationFrame(tick);
  }
  function wake() {
    if (frame || !visible || stopped) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  const resizing = new ResizeObserver(resize);
  resizing.observe(canvas);
  const watching = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  });
  watching.observe(canvas);
  const stop = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(frame);
    resizing.disconnect();
    watching.disconnect();
    stage.dispose();
  };
  canvas.addEventListener("webglcontextlost", () => {
    if (!stopped) onLost();
    stop();
  });
  return { wake, stop };
}

/** Ruft `then` einmal auf, sobald das Element weit genug im Bild ist. */
export function onceVisible(element: Element, then: () => void, options: IntersectionObserverInit = {}) {
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    observer.disconnect();
    then();
  }, options);
  observer.observe(element);
}
