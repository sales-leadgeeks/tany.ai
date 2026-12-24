import AxeBuilder from "@axe-core/playwright";
import { test as base, expect, type Page } from "@playwright/test";

const API_BASE_URL = `http://127.0.0.1:${process.env.MOCK_API_PORT ?? "4000"}`;

type MockState = Partial<{
  chatMode: "ok" | "slow" | "fallback" | "limited" | "error";
  analyticsEnabled: boolean;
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

export async function login(page: Page): Promise<void> {
  if (!page.url().includes("/login")) {
    await page.goto("/login");
  }
  await page.getByLabel("Email").fill(process.env.E2E_ADMIN_EMAIL!);
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_ADMIN_PASSWORD!);
  await page.getByRole("button", { name: "Masuk" }).click();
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
  const { violations } = await new AxeBuilder({ page }).analyze();
  const problems = violations
    .filter(({ impact }) => impact === "serious" || impact === "critical")
    .map(({ id, help, nodes }) => ({ id, help, targets: nodes.slice(0, 5).map((node) => `${node.target.join(" ")} ${node.failureSummary?.split("\n")[1] ?? ""}`) }));
  expect(problems, `accessibility problems on ${page.url()}`).toEqual([]);
}
