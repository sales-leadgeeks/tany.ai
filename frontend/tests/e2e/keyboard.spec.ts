import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";

// axe cannot press keys. This walks through each page with Tab the way somebody
// without a mouse does: everything has to be reachable, in view, and visibly focused.

type Stop = { id: string; name: string; hidden: boolean; clip: { x: number; y: number; width: number; height: number } };

/** Marks everything that Tab should reach and returns the marks. */
function markTabStops(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const candidates = [...document.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, summary, [tabindex]")].filter(
      (element) =>
        element.tabIndex >= 0 && !element.matches(":disabled, [type=hidden]") && !element.closest("[inert], [hidden]") && element.checkVisibility(),
    );
    // Tab enters a group of radio buttons once.
    const stops = candidates.filter((element) => {
      if (!(element instanceof HTMLInputElement) || element.type !== "radio") return true;
      const group = candidates.filter((other): other is HTMLInputElement => other instanceof HTMLInputElement && other.name === element.name);
      return element === (group.find((radio) => radio.checked) ?? group[0]);
    });
    return stops.map((element, index) => {
      element.dataset.stop = String(index);
      return `${index} ${element.getAttribute("aria-label") ?? element.textContent?.trim().slice(0, 40)}`;
    });
  });
}

function currentStop(page: Page): Promise<Stop | null> {
  return page.evaluate(() => {
    const element = document.activeElement as HTMLElement | null;
    if (!element || element === document.body) return null;
    // Switches and radio buttons are drawn by the element around the real input.
    let shown: Element = element;
    while (shown.getBoundingClientRect().width < 8 && shown.parentElement) shown = shown.parentElement;
    const box = shown.getBoundingClientRect();
    const [left, top] = [Math.max(box.left, 0), Math.max(box.top, 0)];
    const [right, bottom] = [Math.min(box.right, innerWidth), Math.min(box.bottom, innerHeight)];
    // Something like a sticky bar may cover a part, but not all of it.
    const points = [0.1, 0.5, 0.9].flatMap((x) => [0.1, 0.5, 0.9].map((y) => [left + (right - left) * x, top + (bottom - top) * y]));
    const seen = points.some(([x, y]) => {
      const hit = document.elementFromPoint(x, y);
      return hit !== null && (shown.contains(hit) || hit.contains(shown));
    });
    const margin = 6;
    const x = Math.max(left - margin, 0);
    const y = Math.max(top - margin, 0);
    return {
      id: element.dataset.stop ?? "",
      name: `${element.tagName.toLowerCase()} "${element.getAttribute("aria-label") ?? element.getAttribute("name") ?? element.textContent?.trim().slice(0, 40)}"`,
      hidden: right <= left || bottom <= top || !seen,
      clip: { x, y, width: Math.max(Math.min(right + margin, innerWidth) - x, 1), height: Math.max(Math.min(bottom + margin, innerHeight) - y, 1) },
    };
  });
}

async function walk(page: Page) {
  const expected = await markTabStops(page);
  const reached = new Set<string>();
  const problems: string[] = [];
  // A date has a stop for each of its parts, and the walk may begin in the middle of
  // the page, where a form took the focus. After the last stop it starts over.
  for (let presses = 0; reached.size < expected.length && presses < 2 * expected.length + 20; presses += 1) {
    await page.keyboard.press("Tab");
    const stop = await currentStop(page);
    if (!stop || reached.has(stop.id)) continue;
    reached.add(stop.id);
    if (stop.hidden) {
      problems.push(`${stop.name} is focused out of sight`);
      continue;
    }
    const options = { clip: stop.clip, animations: "disabled" } as const;
    const focused = await page.screenshot(options);
    await page.evaluate(() => {
      const element = document.activeElement as HTMLElement;
      element.blur();
      (window as unknown as { last: HTMLElement }).last = element;
    });
    const blurred = await page.screenshot(options);
    await page.evaluate(() => (window as unknown as { last: HTMLElement }).last.focus({ preventScroll: true }));
    if (focused.equals(blurred)) problems.push(`${stop.name} looks the same with and without focus`);
  }
  problems.push(...expected.filter((stop) => !reached.has(stop.split(" ")[0])).map((stop) => `Tab never reaches ${stop}`));
  return problems;
}

const ADMIN_PAGES = ["", "/profile", "/skills", "/services", "/projects", "/leads", "/chats", "/integrations", "/ai", "/personalization", "/analytics", "/settings"];

for (const { name, viewport, colorScheme } of [
  { name: "desktop light", viewport: { width: 1440, height: 900 }, colorScheme: "light" },
  { name: "mobile dark", viewport: { width: 390, height: 844 }, colorScheme: "dark" },
] as const) {
  test.describe(`with a keyboard, ${name}`, () => {
    test.use({ viewport, colorScheme, contextOptions: { reducedMotion: "reduce" } });

    test("the public pages can be used", async ({ page }) => {
      for (const route of ["/", "/login", "/403"]) {
        await page.goto(route);
        await page.waitForLoadState("networkidle");
        expect(await walk(page), route).toEqual([]);
      }
    });

    test("the admin panel can be used", async ({ adminPage: page }) => {
      test.setTimeout(180_000);
      for (const route of ADMIN_PAGES) {
        await page.goto(`/admin${route}`);
        await page.waitForLoadState("networkidle");
        expect.soft(await walk(page), `/admin${route}`).toEqual([]);
      }
    });

    test("the editors can be used", async ({ adminPage: page }) => {
      for (const [route, button] of [["/admin/services", "Tambah layanan"], ["/admin/projects", "Tambah proyek"]]) {
        await page.goto(route);
        await page.getByRole("button", { name: button }).click();
        await expect(page.getByRole("form")).toBeVisible();
        expect.soft(await walk(page), route).toEqual([]);
      }
    });
  });
}
