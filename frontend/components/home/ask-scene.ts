import { ARRIVE, countUp, glide, press, SETTLE, typeIn } from "@/src/motion/living-ui";

/** A line of the page, and the question that its own link asks. */
export type ExampleLine = { anchor: string; question: string };

/**
 * All of it is automatic, so it stays below the five seconds of WCAG 2.2.2, together with the
 * cards that land and the light that crosses before (globals.css).
 */
const START_MS = 1200;
const TYPING_MS = 750;
const REST_MS = 200;
/** The delay of .price-band in globals.css. */
const TUBE_DELAY_MS = 200;
/** The tip of the highlighter in the drawing of Marker.tsx. */
const PEN = { width: 220, height: 72, tip: { x: 8, y: 43 }, length: 132 };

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
 * into the question field and sent, and the highlighter marks the line that it is about. Nothing is asked for real, nothing is hidden before, and nothing stays behind.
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
  // After the landing, and never at once: the page is there to be read.
  const [paint] = performance.getEntriesByName("first-contentful-paint");
  await wait(Math.max(300, (paint?.startTime ?? 0) + START_MS - performance.now()), signal);
  if (signal.aborted || document.hidden || input.value || !isUntouched() || !isInView(field)) return touched.abort();

  // The first question that fits on the line of the field.
  field.dataset.showing = "";
  const chosen = lines.find(({ question }) => {
    example.textContent = question;
    return example.scrollWidth <= example.clientWidth;
  });
  const line = chosen && document.getElementById(chosen.anchor);
  const name = line?.querySelector<HTMLElement>(".mark-target");
  const price = line?.querySelector<HTMLElement>("[data-count]");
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
    // The marker runs over the name. Before it is done the tube begins to fill (globals.css),
    // and the price counts with it.
    line.dataset.marked = "";
    await Promise.all([pen?.pull(name, signal), wait(TUBE_DELAY_MS, signal).then(() => price && countUp(price, { signal }))]);
    await wait(REST_MS, signal);

    clear();
    delete line.dataset.marked;
    await pen?.flyHome(signal);
  } finally {
    const wasTouched = signal.aborted;
    clear();
    if (isWide) delete line.dataset.marked;
    pen?.putBack();
    touched.abort();
    if (!isWide && !wasTouched) void markWhenSeen(line, price, outer);
  }
}

/** On a phone the list is further down: its line is marked when the visitor gets there. */
async function markWhenSeen(line: HTMLElement, price: HTMLElement | null | undefined, outer: AbortSignal) {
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
  await wait(TUBE_DELAY_MS, signal);
  if (price) await countUp(price, { signal });
  await wait(1400, signal);
  delete line.dataset.marked;
}

/** Takes the highlighter off the card. Its double lies above the page and can go anywhere. */
function takePen() {
  const marker = document.querySelector<HTMLElement>("#chat .marker");
  const pen = marker?.querySelector<SVGElement>(".marker-pen");
  const card = marker?.offsetParent;
  if (!marker || !pen || !card || marker.offsetWidth === 0) return null;

  const unit = marker.offsetWidth / PEN.width;
  const angle = Number.parseFloat(getComputedStyle(marker).rotate) || 0;
  /** Where the tip is while the pen lies on the card. It is turned around its middle. */
  const home = () => {
    const { left, top } = card.getBoundingClientRect();
    const arm = { x: (PEN.tip.x - PEN.width / 2) * unit, y: (PEN.tip.y - PEN.height / 2) * unit };
    const turn = (angle * Math.PI) / 180;
    return {
      x: left + marker.offsetLeft + (PEN.width / 2) * unit + arm.x * Math.cos(turn) - arm.y * Math.sin(turn),
      y: top + marker.offsetTop + (PEN.height / 2) * unit + arm.x * Math.sin(turn) + arm.y * Math.cos(turn),
    };
  };

  const guide = document.createElement("div");
  guide.className = "lu-guide";
  guide.setAttribute("aria-hidden", "true");
  const double = pen.cloneNode(true) as SVGElement;
  double.removeAttribute("class");
  Object.assign(double.style, { left: `${-PEN.tip.x * unit}px`, top: `${-PEN.tip.y * unit}px`, width: `${PEN.width * unit}px` });
  guide.append(double);

  return {
    flyTo(name: HTMLElement, signal: AbortSignal) {
      const { x, y } = home();
      guide.style.transform = `translate(${x}px, ${y}px) rotate(${angle}deg)`;
      document.body.append(guide);
      pen.style.visibility = "hidden";
      marker.dataset.away = "";
      // It parks in the free space behind the name, so it must not be longer than that.
      const cell = name.closest("h3")?.getBoundingClientRect().right ?? Infinity;
      const room = Math.min(PEN.length, cell - name.getBoundingClientRect().right - 4);
      return glide(guide, name, { at: "start", angle: -5, scale: Math.max(room, 64) / (PEN.width * unit), ms: 500, signal });
    },
    pull: (name: HTMLElement, signal: AbortSignal) => glide(guide, name, { at: "end", dx: 4, arc: 0, ms: 400, easing: ARRIVE, signal }),
    /** It floats in last, goes a little too far and settles. */
    async flyHome(signal: AbortSignal) {
      await glide(guide, home(), { angle, scale: 1, ms: 550, easing: SETTLE, signal });
      delete marker.dataset.away;
    },
    putBack() {
      guide.remove();
      pen.style.visibility = "";
      delete marker.dataset.away;
    },
  };
}
