import type { Page } from "@playwright/test";

import { expect, login, test } from "./fixtures";

/** Holds back all scripts, as a slow connection does, until the returned function is called. */
async function delayScripts(page: Page): Promise<() => Promise<void>> {
  const waiting: (() => void)[] = [];
  let holding = true;
  await page.route("**/_next/static/**/*.js", async (route) => {
    if (holding) await new Promise<void>((resolve) => waiting.push(resolve));
    // The page may be gone by now.
    await route.continue().catch(() => {});
  });
  return async () => {
    holding = false;
    waiting.splice(0).forEach((resolve) => resolve());
    await page.waitForLoadState("networkidle");
  };
}

test("signing in works before the scripts have loaded", async ({ page }) => {
  await delayScripts(page);
  await page.goto("/login?next=%2Fadmin%2Fskills", { waitUntil: "commit" });
  await page.getByLabel("Email").fill(process.env.E2E_ADMIN_EMAIL!);
  await page.getByLabel("Password", { exact: true }).fill("wrong-password");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Email atau password salah.")).toBeVisible();
  expect(page.url()).not.toContain("wrong-password");
  await expect(page.getByLabel("Email")).toHaveValue(process.env.E2E_ADMIN_EMAIL!);

  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_ADMIN_PASSWORD!);
  await page.keyboard.press("Enter");
  await page.waitForURL("**/admin/skills", { waitUntil: "commit" });
});

test("a question typed early can be sent once the chat is ready", async ({ page }) => {
  const release = await delayScripts(page);
  await page.goto("/", { waitUntil: "commit" });
  const question = page.locator("#chat textarea");
  await question.fill("Berapa harganya?");
  await expect(page.locator("#chat").getByRole("button", { name: "Tanya", exact: true })).toBeDisabled();
  await expect(page.locator("#contact").getByRole("button", { name: "Kirim pesan" })).toBeDisabled();
  await release();
  await expect(question).toHaveValue("Berapa harganya?");
  await question.press("Enter");
  await expect(page.locator("#chat").getByRole("button", { name: "Salin jawaban" })).toBeVisible();
  await expect(question).toHaveValue("");
});

test("admin forms wait until nothing typed can get lost", async ({ page }) => {
  await login(page);
  const release = await delayScripts(page);
  for (const route of ["/admin/profile", "/admin/skills", "/admin/ai", "/admin/settings"]) {
    await page.goto(route, { waitUntil: "commit" });
    const field = page.locator("main form input:visible").first();
    await expect(field, route).toBeDisabled();
  }
  await release();
  await expect(page.getByLabel("Password saat ini")).toBeEnabled();
});
