import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { render } from "@/tests/helpers/render";

import { duration, easing, originOf, travel } from "./motion";
import { useListMotion } from "./use-list-motion";

type Call = { element: Element; keyframes: PropertyIndexedKeyframes; animation: { cancel: ReturnType<typeof vi.fn>; onfinish: (() => void) | null } };

const root = document.documentElement.style;
let calls: Call[];

/** jsdom has neither animations nor layout: this records the first and places lines 40px apart. */
beforeEach(() => {
  calls = [];
  root.setProperty("--t-move", "400ms");
  root.setProperty("--t-ui", "0.22s");
  Element.prototype.animate = function (keyframes) {
    const animation = { cancel: vi.fn(), onfinish: null };
    calls.push({ element: this, keyframes: keyframes as PropertyIndexedKeyframes, animation });
    return animation as unknown as Animation;
  };
  Element.prototype.getAnimations = () => [];
  vi.stubGlobal("DOMMatrixReadOnly", class { m42 = 0; });
  vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
    return [...(this.parentElement?.children ?? [])].indexOf(this) * 40;
  });
});

afterEach(() => {
  root.cssText = "";
  Reflect.deleteProperty(Element.prototype, "animate");
  Reflect.deleteProperty(Element.prototype, "getAnimations");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("tokens", () => {
  it("come from the stylesheet, in either unit", () => {
    expect(duration("--t-move")).toBe(400);
    expect(duration("--t-ui")).toBe(220);
    root.setProperty("--t-move", "0s");
    expect(duration("--t-move")).toBe(0);
    expect(easing()).toBe("ease-out");
  });

  it("are zero in a browser that cannot animate", () => {
    Reflect.deleteProperty(Element.prototype, "animate");
    expect(duration("--t-move")).toBe(0);
  });
});

describe("travel", () => {
  it("moves a copy that nobody hears twice, and cleans up", () => {
    const { container } = render(<p style={{ fontSize: "30px" }}>Berapa harganya?</p>);
    const target = container.querySelector("p")!;
    travel(target, { ...originOf(target), fontSize: 15 });
    const copy = document.body.lastElementChild!;
    expect(copy).toHaveAttribute("aria-hidden", "true");
    expect(calls[1].keyframes.transform).toEqual(["translate(0px, 0px) scale(0.5)", "none"]);
    calls[1].animation.onfinish?.();
    expect(copy.isConnected).toBe(false);
    expect(target.isConnected).toBe(true);
  });

  it("keeps the colour that the text has on its own surface", () => {
    const { container } = render(
      <>
        <style>{"body { color: rgb(246, 243, 255); } .on-color p { color: rgb(36, 16, 31); }"}</style>
        <div className="on-color">
          <p>Berapa harganya?</p>
        </div>
      </>,
    );
    const target = container.querySelector("p")!;
    travel(target, originOf(target));
    expect(getComputedStyle(document.body.lastElementChild!).color).toBe("rgb(36, 16, 31)");
  });

  it("can be ended early", () => {
    const { container } = render(<p>Berapa lama?</p>);
    const target = container.querySelector("p")!;
    const end = travel(target, originOf(target));
    const copy = document.body.lastElementChild!;
    end();
    expect(copy.isConnected).toBe(false);
  });

  it("does nothing when motion is off", () => {
    root.setProperty("--t-move", "0s");
    const { container } = render(<p>Berapa lama?</p>);
    const before = document.body.childElementCount;
    travel(container.querySelector("p")!, originOf(container));
    expect(document.body.childElementCount).toBe(before);
    expect(calls).toHaveLength(0);
  });
});

describe("useListMotion", () => {
  let skip: () => void;
  function List({ ids }: { ids: string[] }) {
    const { listRef, skipNext } = useListMotion<HTMLUListElement>(ids);
    // The test calls it the way a drop does, between two renders.
    skip = skipNext;
    return (
      <ul ref={listRef}>
        {ids.map((id) => (
          <li key={id} data-line={id}>
            {id}
          </li>
        ))}
      </ul>
    );
  }
  const moves = () => calls.map(({ element, keyframes }) => [element.textContent, keyframes.transform ?? "fade"]);

  it("stands still when it opens, then glides lines to their new places", () => {
    const { rerender } = render(<List ids={["a", "b"]} />);
    expect(calls).toHaveLength(0);
    rerender(<List ids={["b", "a", "c"]} />);
    expect(moves()).toEqual([
      ["b", ["translateY(40px)", "none"]],
      ["a", ["translateY(-40px)", "none"]],
      ["c", "fade"],
    ]);
  });

  it("does not repeat a move that dragging has shown", () => {
    const { rerender } = render(<List ids={["a", "b"]} />);
    skip();
    rerender(<List ids={["b", "a"]} />);
    expect(calls).toHaveLength(0);
    rerender(<List ids={["a", "b"]} />);
    expect(calls).toHaveLength(2);
  });
});
