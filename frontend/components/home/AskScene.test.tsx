import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { render, waitFor } from "@/tests/helpers/render";

import { AskScene, isSceneDue } from "./AskScene";

const scene = vi.hoisted(() => ({ play: vi.fn(async () => {}) }));
vi.mock("./ask-scene", () => ({ playAskScene: scene.play }));

const lines = [{ anchor: "service-1", question: "Ceritakan tentang Website" }];
const motion = (reduced: boolean) => {
  window.matchMedia = vi.fn(() => ({ matches: reduced })) as unknown as typeof window.matchMedia;
};

beforeEach(() => motion(false));
afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
  scene.play.mockClear();
});

describe("AskScene", () => {
  it("plays with the questions of the list, and stops when it leaves the page", async () => {
    const { container, unmount } = render(<AskScene lines={lines} />);
    await waitFor(() => expect(scene.play).toHaveBeenCalledOnce());
    const [given, signal, onStart] = scene.play.mock.calls[0] as unknown as [typeof lines, AbortSignal, () => void];
    expect(given).toBe(lines);
    expect(isSceneDue()).toBe(true);
    onStart();
    expect(isSceneDue()).toBe(false);
    expect(container).toBeEmptyDOMElement();
    unmount();
    expect(signal.aborted).toBe(true);
  });

  it("does not play when it was gone before its code arrived", async () => {
    render(<AskScene lines={lines} />).unmount();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(scene.play).not.toHaveBeenCalled();
  });

  it("is only due once per session, and never with reduced motion or without storage", () => {
    expect(isSceneDue()).toBe(true);
    motion(true);
    expect(isSceneDue()).toBe(false);
    motion(false);
    sessionStorage.setItem("tany_scene", "1");
    expect(isSceneDue()).toBe(false);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(isSceneDue()).toBe(false);
  });
});
