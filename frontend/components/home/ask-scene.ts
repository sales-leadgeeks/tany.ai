import { ARRIVE, glide, press, push, typeIn } from "@/src/motion/living-ui";

/** A line of the page, and the question that its own link asks. */
export type ExampleLine = { anchor: string; question: string };

/** All of it is automatic, so it stays below the five seconds of WCAG 2.2.2. */
const TYPING_MS = 1200;
const REST_MS = 500;
/** Time to read the name at the top before anything moves. */
const DELAY_MS = 900;
/** The tip of the highlighter in the drawing of Desk.tsx, which is 150 wide. */
const PEN = { width: 150, tip: { x: 146, y: 13.5 }, length: 104 };

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(timer), resolve()), { once: true });
  });
}

/** Aborts with the outer signal, and as soon as the visitor does one of these things. */
function untilTouched(outer: AbortSignal, events: string[]): AbortController {
  const controller = new AbortController();
  const stop = () => controller.abort();
  if (outer.aborted) stop();
  outer.addEventListener("abort", stop, { signal: controller.signal });
  for (const event of events) window.addEventListener(event, stop, { capture: true, passive: true, signal: controller.signal });
  return controller;
}

const isInView = (element: Element) => {
  const { top, bottom, height } = element.getBoundingClientRect();
  return height > 0 && top >= 0 && bottom <= window.innerHeight;
};
/** The suggestions are there as long as nobody has asked anything. */
const isUntouched = () => document.querySelector("#chat [data-topic]") !== null;

/**
 * "Ask here, and the owner's own price list answers there", shown once: an example is typed
 * into the question field and sent, and the highlighter of the desk marks the line that it
 * is about. Nothing is asked for real, nothing is hidden before, and nothing stays behind.
 */
export async function playAskScene(lines: ExampleLine[], outer: AbortSignal, onStart: () => void): Promise<void> {
  const field = document.querySelector<HTMLElement>("[data-ask-field]");
  const example = field?.querySelector<HTMLElement>("[data-example]");
  const input = field?.querySelector("textarea");
  const send = field?.querySelector<HTMLElement>("button[type=submit]");
  if (!field || !example || !input || !send) return;

  const touched = untilTouched(outer, ["pointerdown", "keydown", "wheel", "touchstart", "scroll", "focusin", "resize", "visibilitychange"]);
  const { signal } = touched;
  await document.fonts?.ready;
  await wait(DELAY_MS, signal);
  if (signal.aborted || document.hidden || input.value || !isUntouched() || !isInView(field)) return touched.abort();

  // The first question that fits on the line of the field.
  field.dataset.showing = "";
  const chosen = lines.find(({ question }) => {
    example.textContent = question;
    return example.scrollWidth <= example.clientWidth;
  });
  const line = chosen && document.getElementById(chosen.anchor);
  const name = line?.querySelector<HTMLElement>(".mark-target");
  const price = line?.querySelector<HTMLElement>("[data-price]");
  const isWide = window.matchMedia("(min-width: 64rem)").matches;
  const pen = isWide ? takePen() : null;
  const clear = () => {
    delete field.dataset.showing;
    example.textContent = "";
  };
  if (!chosen || !line || !name || (isWide && !isInView(line))) {
    pen?.putBack();
    clear();
    return touched.abort();
  }

  onStart();
  try {
    await typeIn(example, { cps: Math.max(15, chosen.question.length / (TYPING_MS / 1000)), signal });
    await press(send, { signal });
    if (!isWide) return;

    await pen?.flyTo(name, signal);
    line.dataset.marked = "";
    await pen?.pull(name, signal);
    // The price fills behind its bar (globals.css) while it comes closer.
    if (price) await push(price, { ms: 800, signal });
    await wait(REST_MS, signal);

    clear();
    delete line.dataset.marked;
    await Promise.all([price && push(price, { to: 1, ms: 450, signal }), pen?.flyHome(signal)]);
  } finally {
    const wasTouched = signal.aborted;
    clear();
    if (isWide) delete line.dataset.marked;
    if (price) void push(price, { to: 1, signal: AbortSignal.abort() });
    pen?.putBack();
    touched.abort();
    if (!isWide && !wasTouched) void markWhenSeen(line, outer);
  }
}

/** On a phone the list is further down: its line is marked when the visitor gets there. */
async function markWhenSeen(line: HTMLElement, outer: AbortSignal) {
  // A tap may ask a real question, which marks lines of its own. Scrolling may go on.
  const { signal } = untilTouched(outer, ["click", "submit", "keydown"]);
  let observer: IntersectionObserver | undefined;
  await new Promise<void>((resolve) => {
    signal.addEventListener("abort", () => resolve(), { once: true });
    // The whole line has to be above the bar at the bottom.
    observer = new IntersectionObserver((entries) => entries.some(({ isIntersecting }) => isIntersecting) && resolve(), {
      rootMargin: "0px 0px -84px 0px",
      threshold: 0.95,
    });
    observer.observe(line);
  });
  observer?.disconnect();
  if (signal.aborted || !isUntouched()) return;
  line.dataset.marked = "";
  await wait(2400, signal);
  delete line.dataset.marked;
}

/** Takes the highlighter off the desk. Its double lies above the page and can go anywhere. */
function takePen() {
  const pen = document.querySelector<SVGElement>("#chat .desk-pen");
  const desk = pen?.parentElement;
  if (!pen || !desk || desk.getClientRects().length === 0 || desk.getBoundingClientRect().height === 0) return null;

  const width = Number.parseFloat(getComputedStyle(pen).width);
  const unit = width / PEN.width;
  /** Where the tip is while the pen lies on the desk. */
  const home = () => {
    const style = getComputedStyle(pen);
    const [originX, originY] = style.transformOrigin.split(" ").map(Number.parseFloat);
    const matrix = new DOMMatrixReadOnly(style.transform);
    const tip = matrix.transformPoint({ x: PEN.tip.x * unit - originX, y: PEN.tip.y * unit - originY });
    const { left, top } = desk.getBoundingClientRect();
    return { x: left + originX + tip.x, y: top + originY + tip.y, angle: (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI };
  };

  const guide = document.createElement("div");
  guide.className = "lu-guide";
  guide.setAttribute("aria-hidden", "true");
  const double = pen.cloneNode(true) as SVGElement;
  double.removeAttribute("class");
  Object.assign(double.style, { left: `${-PEN.tip.x * unit}px`, top: `${-PEN.tip.y * unit}px`, width: `${width}px` });
  guide.append(double);

  return {
    flyTo(name: HTMLElement, signal: AbortSignal) {
      const { x, y, angle } = home();
      guide.style.transform = `translate(${x}px, ${y}px) rotate(${angle}deg)`;
      document.body.append(guide);
      pen.style.visibility = "hidden";
      // It parks in the free space behind the name, so it must not be longer than that.
      const cell = name.closest("h3")?.getBoundingClientRect().right ?? Infinity;
      const room = Math.min(PEN.length, cell - name.getBoundingClientRect().right - 4);
      return glide(guide, name, { at: "start", angle: -176, scale: Math.max(room, 56) / width, signal });
    },
    pull: (name: HTMLElement, signal: AbortSignal) => glide(guide, name, { at: "end", dx: 3, arc: 0, ms: 400, easing: ARRIVE, signal }),
    flyHome(signal: AbortSignal) {
      const { angle, ...point } = home();
      return glide(guide, point, { angle, scale: 1, ms: 550, signal });
    },
    putBack() {
      guide.remove();
      pen.style.visibility = "";
    },
  };
}
