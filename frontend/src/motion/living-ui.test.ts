import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { glide, press, push, typeIn } from "./living-ui";

/** Animations that end when the test says so. */
type Fake = { cancel: ReturnType<typeof vi.fn>; onfinish: (() => void) | null; keyframes: unknown };
let animations: Fake[] = [];
let reduced = false;

/** jsdom has no matrices. This one reads the transforms that the kit writes. */
class Matrix {
  a = 1;
  b = 0;
  e = 0;
  f = 0;
  constructor(transform = "") {
    const [, x, y, angle, scale] = /translate\((.+)px, (.+)px\) rotate\((.+)deg\) scale\((.+)\)/.exec(transform) ?? [0, 0, 0, 0, 1].map(String);
    const turn = (Number(angle) * Math.PI) / 180;
    Object.assign(this, { a: Math.cos(turn) * Number(scale), b: Math.sin(turn) * Number(scale), e: Number(x), f: Number(y) });
  }
}

beforeEach(() => {
  animations = [];
  reduced = false;
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  vi.stubGlobal("DOMMatrixReadOnly", Matrix);
  window.matchMedia = vi.fn(() => ({ matches: reduced })) as unknown as typeof window.matchMedia;
  Element.prototype.animate = vi.fn((keyframes) => {
    const animation: Fake = { cancel: vi.fn(), onfinish: null, keyframes };
    animations.push(animation);
    return animation as unknown as Animation;
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  delete (Element.prototype as Partial<Element>).animate;
});

const add = (tag: string, text = "") => {
  const element = Object.assign(document.createElement(tag), { textContent: text });
  document.body.append(element);
  return element;
};
/** Whether a promise is done, without waiting for it. */
const isDone = async (promise: Promise<void>) => (await Promise.race([promise.then(() => true), Promise.resolve().then(() => Promise.resolve()).then(() => false)]));

describe("typeIn", () => {
  it("shows the text letter by letter, and all of it to screen readers", async () => {
    const line = add("p", "Halo dunia");
    const done = typeIn(line, { cps: 10 });
    vi.advanceTimersByTime(420);
    expect(line.querySelector(".lu-sr")).toHaveTextContent("Halo dunia");
    expect(line.querySelector(".lu-typed")).toHaveTextContent("Halo");
    // The rest keeps its place, so nothing moves.
    expect(line.querySelector(".lu-rest")?.textContent).toBe(" dunia");
    vi.advanceTimersByTime(1000);
    await done;
    expect(line.innerHTML).toBe("Halo dunia");
  });

  it("can be called twice, and starts again from the whole text", async () => {
    const line = add("p", "Halo");
    const first = typeIn(line);
    vi.advanceTimersByTime(100);
    const second = typeIn(line);
    await first;
    expect(line.querySelector(".lu-sr")).toHaveTextContent("Halo");
    vi.advanceTimersByTime(1000);
    await second;
    expect(line.innerHTML).toBe("Halo");
  });
});

describe("every motion", () => {
  const start = (options: { signal?: AbortSignal } = {}) => {
    const button = add("button", "Tanya");
    const guide = add("div");
    return {
      button,
      guide,
      all: [press(button, options), glide(guide, { x: 30, y: 40 }, { angle: 90, scale: 2, ...options }), push(add("p"), { to: 1.06, ...options })],
    };
  };

  it("is at its end at once with reduced motion", async () => {
    reduced = true;
    const { guide, all } = start();
    await Promise.all(all);
    expect(animations).toHaveLength(0);
    expect(guide.style.transform).toBe("translate(30px, 40px) rotate(90deg) scale(2)");
    expect(document.querySelector(".lu-ring")).toBeNull();
  });

  it("goes to its end when it is aborted", async () => {
    const controller = new AbortController();
    const { guide, all } = start({ signal: controller.signal });
    expect(document.querySelector(".lu-ring")).not.toBeNull();
    expect(await isDone(all[1])).toBe(false);
    controller.abort();
    await Promise.all(all);
    expect(animations.every(({ cancel }) => cancel.mock.calls.length === 1)).toBe(true);
    expect(guide.style.transform).toBe("translate(30px, 40px) rotate(90deg) scale(2)");
    expect(document.querySelector(".lu-ring")).toBeNull();
  });
});

describe("press", () => {
  it("leaves one ring at most, and none in the end", async () => {
    const button = add("button", "Tanya");
    const first = press(button);
    const second = press(button);
    await first;
    expect(document.querySelectorAll(".lu-ring")).toHaveLength(1);
    animations.at(-1)?.onfinish?.();
    await second;
    expect(document.querySelectorAll(".lu-ring")).toHaveLength(0);
  });
});

describe("glide", () => {
  const box = { left: 100, right: 200, top: 50, height: 20 } as DOMRect;

  it("flies in a curve from where it is and parks beside the target", async () => {
    const guide = add("div");
    guide.style.transform = "translate(10px, 20px) rotate(0deg) scale(1)";
    const target = add("span");
    target.getClientRects = () => [box] as unknown as DOMRectList;
    const done = glide(guide, target, { dx: 8, dy: -2 });
    const frames = animations[0].keyframes as { transform: string }[];
    expect(frames[0].transform).toBe("translate(10px, 20px) rotate(0deg) scale(1)");
    expect(frames.at(-1)?.transform).toBe("translate(208px, 58px) rotate(0deg) scale(1)");
    // Half way it is above the straight line.
    expect(Number(/, (.+?)px\)/.exec(frames[12].transform)?.[1])).toBeLessThan(39);
    animations[0].onfinish?.();
    await done;
    expect(guide.style.transform).toBe("translate(208px, 58px) rotate(0deg) scale(1)");
  });

  it("can go straight to the beginning of a text", () => {
    const guide = add("div");
    const target = add("span");
    target.getClientRects = () => [box] as unknown as DOMRectList;
    void glide(guide, target, { at: "start", arc: 0 });
    const frames = animations[0].keyframes as { transform: string }[];
    expect(frames[12].transform).toBe("translate(50px, 30px) rotate(0deg) scale(1)");
  });
});

describe("push", () => {
  it("brings a detail closer, and leaves no trace when it goes back", async () => {
    const detail = add("p");
    const closer = push(detail);
    animations[0].onfinish?.();
    await closer;
    expect(detail.style.transform).toBe("scale(1.06)");
    const back = push(detail, { to: 1 });
    animations[1].onfinish?.();
    await back;
    expect(detail.getAttribute("style") ?? "").toBe("");
  });
});
