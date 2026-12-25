import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { test as base, expect, type Page } from "@playwright/test";

export const API_BASE_URL = `http://127.0.0.1:${process.env.MOCK_API_PORT ?? "4000"}`;

type MockState = Partial<{
  chatMode: "ok" | "slow" | "fallback" | "limited" | "error";
  analyticsEnabled: boolean;
  role: "admin" | "tenant_admin";
}>;

type Fixtures = {
  /** Browser console errors and uncaught exceptions; the test fails if any remain. */
  consoleErrors: string[];
  /** Adjusts the mock backend's behaviour for the current test. */
  mockState: (state: MockState) => Promise<void>;
  /** A page already signed in as the admin, on /admin. */
  adminPage: Page;
};

export const test = base.extend<Fixtures>({
  consoleErrors: [
    async ({ page, request }, provide) => {
      await request.post(`${API_BASE_URL}/__test__/reset`);
      const errors: string[] = [];
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(`${message.text()} (${message.location().url})`);
      });
      page.on("pageerror", (error) => errors.push(`uncaught: ${error.message}`));
      await provide(errors);
      expect(errors, "unexpected browser console errors").toEqual([]);
    },
    { auto: true },
  ],
  mockState: async ({ request }, provide) => {
    await provide(async (state) => {
      await request.post(`${API_BASE_URL}/__test__/state`, { data: state });
    });
  },
  adminPage: async ({ page }, provide) => {
    await login(page);
    await provide(page);
  },
});

export { expect };

/** The web server of an installation with several sites; see playwright.config.ts. */
export const SITES_PORT = Number(process.env.PORT ?? 3000) + 1;

export async function login(page: Page): Promise<void> {
  if (!page.url().includes("/login")) {
    await page.goto("/login");
  }
  await page.getByLabel("Email").fill(process.env.E2E_ADMIN_EMAIL!);
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_ADMIN_PASSWORD!);
  await page.getByRole("button", { name: /^(Masuk|Sign in)$/ }).click();
  await page.waitForURL(/\/admin/);
}

/** Asserts that the page does not scroll sideways. */
export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, "horizontal overflow in px").toBeLessThanOrEqual(0);
}

/** Asserts that axe finds no serious or critical accessibility problem. */
export async function expectAccessible(page: Page): Promise<void> {
  // Halfway through a transition the colours are neither the old nor the new ones.
  await page.evaluate(() =>
    Promise.allSettled(document.getAnimations().filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity).map(({ finished }) => finished)),
  );
  const { violations } = await new AxeBuilder({ page }).analyze();
  const problems = violations
    .filter(({ impact }) => impact === "serious" || impact === "critical")
    .map(({ id, help, nodes }) => ({ id, help, targets: nodes.slice(0, 5).map((node) => `${node.target.join(" ")} ${node.failureSummary?.split("\n")[1] ?? ""}`) }));
  expect(problems, `accessibility problems on ${page.url()}`).toEqual([]);
}

type MessageTree = { [key: string]: string | MessageTree };

function readMessages(locale: "id" | "en"): Map<string, string> {
  const directory = path.join(__dirname, "../../messages", locale);
  const texts = new Map<string, string>();
  const visit = (node: MessageTree, prefix: string) => {
    for (const [key, value] of Object.entries(node)) {
      if (typeof value === "string") texts.set(prefix + key, value);
      else visit(value, `${prefix}${key}.`);
    }
  };
  for (const file of readdirSync(directory)) {
    visit(JSON.parse(readFileSync(path.join(directory, file), "utf8")) as MessageTree, `${path.parse(file).name}.`);
  }
  return texts;
}

/** Asserts that the page is in English: no Indonesian message and no bare message key. */
export async function expectEnglish(page: Page): Promise<void> {
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const shown = await page.evaluate(() => {
    const texts: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!["SCRIPT", "STYLE"].includes(node.parentElement?.tagName ?? "")) texts.push(node.textContent?.trim() ?? "");
    }
    for (const element of document.querySelectorAll("[aria-label], [placeholder], [alt], [aria-valuetext]")) {
      for (const name of ["aria-label", "placeholder", "alt", "aria-valuetext"]) texts.push(element.getAttribute(name) ?? "");
    }
    return texts.filter(Boolean);
  });
  const english = new Set(readMessages("en").values());
  const indonesian = new Set([...readMessages("id").values()].filter((text) => !english.has(text)));
  expect(shown.filter((text) => indonesian.has(text)), `Indonesian texts on ${page.url()}`).toEqual([]);
  const key = /^(admin|chat|common|content|errors|insights|login|site)(\.\w+)+$/;
  expect(shown.filter((text) => key.test(text)), `message keys on ${page.url()}`).toEqual([]);
}

/** Answers the question in the open dialog with one of its buttons. */
export async function answer(page: Page, button: string) {
  await page.getByRole("dialog").getByRole("button", { name: button, exact: true }).click();
}
