import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { render, waitFor } from "@/tests/helpers/render";

import { Lottie } from "./Lottie";

const player = vi.hoisted(() => ({ loadAnimation: vi.fn() }));
vi.mock("lottie-web/build/player/lottie_light", () => ({ default: player }));

const data = { layers: [1] };
const source = async () => ({ default: data });
const animation = { addEventListener: vi.fn(), goToAndStop: vi.fn(), destroy: vi.fn(), totalFrames: 54 };

function motion(reduced: boolean) {
  window.matchMedia = vi.fn(() => ({ matches: reduced })) as unknown as typeof window.matchMedia;
}

beforeEach(() => player.loadAnimation.mockReturnValue(animation));
afterEach(() => vi.clearAllMocks());

describe("Lottie", () => {
  it("plays once on a copy of the data, and cleans up", async () => {
    motion(false);
    const { container, unmount } = render(<Lottie source={source} />);
    await waitFor(() => expect(player.loadAnimation).toHaveBeenCalledOnce());
    const options = player.loadAnimation.mock.calls[0][0];
    expect(options).toMatchObject({ loop: false, autoplay: true, renderer: "svg", container: container.firstChild });
    expect(options.animationData).toEqual(data);
    expect(options.animationData).not.toBe(data);
    unmount();
    expect(animation.destroy).toHaveBeenCalledOnce();
  });

  it("shows the finished picture with reduced motion, once it has been drawn", async () => {
    motion(true);
    render(<Lottie source={source} />);
    await waitFor(() => expect(player.loadAnimation).toHaveBeenCalledWith(expect.objectContaining({ autoplay: false })));
    expect(animation.goToAndStop).not.toHaveBeenCalled();
    const [event, drawn] = animation.addEventListener.mock.calls[0];
    expect(event).toBe("DOMLoaded");
    drawn();
    expect(animation.goToAndStop).toHaveBeenCalledWith(53, true);
  });

  it("does not start when it is gone before the files arrive, or when they never do", async () => {
    motion(false);
    render(<Lottie source={source} />).unmount();
    render(<Lottie source={() => Promise.reject(new Error("offline"))} />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(player.loadAnimation).not.toHaveBeenCalled();
  });
});
