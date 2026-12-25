// A small motion kit on the Web Animations API: a plain module without dependencies.
//
// Every function returns a promise that resolves when the motion is over. With reduced
// motion, or when `signal` is aborted, the final state is there at once. Calling one again
// on the same element ends the first call, so React's double effects do no harm.

export const ARRIVE = "cubic-bezier(.22,1,.36,1)";
export const TRAVEL = "cubic-bezier(.65,0,.35,1)";
/** A little too far, and back: something that settles. */
export const SETTLE = "cubic-bezier(.34,1.4,.64,1)";

/** What is running: element → name of the motion → a function that ends it. */
const running = new WeakMap();

const isStill = () =>
  typeof Element.prototype.animate !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * @param {Element} el
 * @param {string} name
 * @param {AbortSignal | undefined} signal
 * @param {{ play: (end: () => void) => void, settle: () => void }} motion `settle` shows the
 *   final state and removes what `play` has added. It also works when `play` never ran.
 * @returns {Promise<void>}
 */
function run(el, name, signal, { play, settle }) {
  const motions = running.get(el) ?? new Map();
  running.set(el, motions);
  motions.get(name)?.();
  return new Promise((resolve) => {
    const end = () => {
      if (motions.get(name) !== end) return;
      motions.delete(name);
      signal?.removeEventListener("abort", end);
      settle();
      resolve();
    };
    motions.set(name, end);
    if (isStill() || signal?.aborted) return end();
    signal?.addEventListener("abort", end);
    play(end);
  });
}

/**
 * Types the text of an element. What is still to come keeps its place but cannot be seen,
 * and screen readers get the whole line at once. Plain text is left at the end.
 *
 * @param {HTMLElement} el
 * @param {{ cps?: number, signal?: AbortSignal }} [options] Characters per second.
 */
export function typeIn(el, { cps = 15, signal } = {}) {
  let frame = 0;
  // A call that is still typing has to put the text back before it is read.
  running.get(el)?.get("type")?.();
  const text = el.textContent ?? "";
  return run(el, "type", signal, {
    play(end) {
      const part = (className) => Object.assign(document.createElement("span"), { className });
      const line = part("lu-sr");
      const picture = part("");
      const typed = part("lu-typed");
      const rest = part("lu-rest");
      line.textContent = text;
      picture.setAttribute("aria-hidden", "true");
      picture.append(typed, rest);
      el.replaceChildren(line, picture);
      const start = performance.now();
      const step = (now) => {
        const count = Math.floor(((now - start) / 1000) * cps);
        typed.textContent = text.slice(0, count);
        rest.textContent = text.slice(count);
        if (count >= text.length) end();
        else frame = requestAnimationFrame(step);
      };
      step(start);
    },
    settle() {
      cancelAnimationFrame(frame);
      el.textContent = text;
    },
  });
}

/**
 * A button that is pressed: it dips and sends out one ring.
 *
 * @param {HTMLElement} button
 * @param {{ signal?: AbortSignal }} [options]
 */
export function press(button, { signal } = {}) {
  /** @type {Animation[]} */
  let motions = [];
  const ring = document.createElement("span");
  return run(button, "press", signal, {
    play(end) {
      const { left, top, width, height } = button.getBoundingClientRect();
      ring.className = "lu-ring";
      ring.setAttribute("aria-hidden", "true");
      Object.assign(ring.style, {
        left: `${left}px`,
        top: `${top}px`,
        width: `${width}px`,
        height: `${height}px`,
        borderRadius: getComputedStyle(button).borderRadius,
      });
      document.body.append(ring);
      const grown = `scale(${1 + 28 / width}, ${1 + 28 / height})`;
      motions = [
        button.animate({ transform: ["none", "scale(.95)", "none"] }, { duration: 280, easing: "ease-in-out" }),
        ring.animate({ transform: ["none", grown], opacity: [0.7, 0] }, { duration: 320, delay: 60, easing: ARRIVE, fill: "both" }),
      ];
      motions[1].onfinish = end;
    },
    settle() {
      motions.forEach((motion) => motion.cancel());
      ring.remove();
    },
  });
}

/** Where a guide is now, read from its transform. It may be an SVG, which has no offsets. */
function poseOf(guide) {
  const { transform } = getComputedStyle(guide);
  const { a, b, e, f } = new DOMMatrixReadOnly(transform === "none" ? undefined : transform);
  return { x: e, y: f, angle: (Math.atan2(b, a) * 180) / Math.PI, scale: Math.hypot(a, b) };
}

const poseText = ({ x, y, angle, scale }) => `translate(${x}px, ${y}px) rotate(${angle}deg) scale(${scale})`;

/**
 * Lets a guide fly in a gentle curve and park beside a target. The guide is fixed at the top
 * left of the window (`.lu-guide`), and its transform says where it is.
 *
 * @param {HTMLElement | SVGElement} guide
 * @param {Element | { x: number, y: number }} target An element, or a point in the window.
 * @param {object} [options]
 * @param {"start" | "end"} [options.at] The side of the target to park at.
 * @param {number} [options.dx]
 * @param {number} [options.dy]
 * @param {number} [options.angle] Final angle in degrees.
 * @param {number} [options.scale] Final size.
 * @param {number} [options.arc] Height of the curve as a share of the way; 0 is a straight line.
 * @param {number} [options.ms]
 * @param {string} [options.easing]
 * @param {AbortSignal} [options.signal]
 */
export function glide(guide, target, { at = "end", dx = 0, dy = 0, angle, scale, arc = 0.22, ms = 600, easing = TRAVEL, signal } = {}) {
  /** @type {Animation | undefined} */
  let motion;
  running.get(guide)?.get("glide")?.();
  const from = poseOf(guide);
  const to = { ...pointAt(target, at), angle: angle ?? from.angle, scale: scale ?? from.scale };
  to.x += dx;
  to.y += dy;
  return run(guide, "glide", signal, {
    play(end) {
      const way = { x: to.x - from.x, y: to.y - from.y };
      // The curve bends to the upper side of the way, like a thrown thing.
      const side = way.x < 0 ? -1 : 1;
      const bend = { x: from.x + way.x / 2 + way.y * arc * side, y: from.y + way.y / 2 - way.x * arc * side };
      const steps = 24;
      const frames = Array.from({ length: steps + 1 }, (_, index) => {
        const t = index / steps;
        const curve = (start, middle, stop) => (1 - t) ** 2 * start + 2 * (1 - t) * t * middle + t ** 2 * stop;
        return {
          transform: poseText({
            x: curve(from.x, bend.x, to.x),
            y: curve(from.y, bend.y, to.y),
            angle: from.angle + (to.angle - from.angle) * t,
            scale: from.scale + (to.scale - from.scale) * t,
          }),
        };
      });
      motion = guide.animate(frames, { duration: ms, easing });
      motion.onfinish = end;
    },
    settle() {
      motion?.cancel();
      guide.style.transform = poseText(to);
    },
  });
}

/** The middle of one end of an element. A text over several lines counts by its first one. */
function pointAt(target, at) {
  if (!(target instanceof Element)) return { ...target };
  const { left, right, top, height } = target.getClientRects()[0] ?? target.getBoundingClientRect();
  return { x: at === "end" ? right : left, y: top + height / 2 };
}

/** "5.000.000" as a number and the sign between its groups, or null for anything else. */
function parseAmount(text) {
  const [, , sign] = /^(\d{1,3})(?:([.,\u00a0\u202f ])\d{3})+$/.exec(text) ?? [];
  if (!sign && !/^\d+$/.test(text)) return null;
  return { value: Number(text.replace(/\D/g, "")), sign: sign ?? "" };
}

/**
 * Counts every amount in a text up from zero: slow, fast, slow. Each amount keeps its room, so
 * nothing beside it moves. Plain text is left at the end.
 *
 * @param {HTMLElement} el
 * @param {{ ms?: number, signal?: AbortSignal }} [options]
 */
export function countUp(el, { ms = 800, signal } = {}) {
  let frame = 0;
  running.get(el)?.get("count")?.();
  const text = el.textContent ?? "";
  return run(el, "count", signal, {
    play(end) {
      const amounts = [];
      el.replaceChildren(
        ...text.split(/(\d[\d.,\u00a0\u202f]*\d|\d)/).map((part) => {
          const amount = parseAmount(part);
          if (!amount) return part;
          const span = Object.assign(document.createElement("span"), { className: "lu-amount", textContent: part });
          amounts.push({ span, ...amount });
          return span;
        }),
      );
      // Measured first and written then, or every amount would be laid out again.
      const widths = amounts.map(({ span }) => span.getBoundingClientRect().width);
      amounts.forEach(({ span }, index) => (span.style.width = `${widths[index]}px`));
      const start = performance.now();
      const step = (now) => {
        const t = Math.min(1, Math.max(0, (now - start) / ms));
        const share = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
        for (const { span, value, sign } of amounts) span.textContent = String(Math.round(value * share)).replace(/\B(?=(\d{3})+$)/g, sign);
        if (t === 1) end();
        else frame = requestAnimationFrame(step);
      };
      step(start);
    },
    settle() {
      cancelAnimationFrame(frame);
      el.textContent = text;
    },
  });
}
