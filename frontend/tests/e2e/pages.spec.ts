import { answer, API_BASE_URL, expect, expectAccessible, expectEnglish, expectNoHorizontalOverflow, login, test } from "./fixtures";

const PUBLIC_ROUTES = ["/", "/login", "/403"];
const ADMIN_ROUTES = [
  "/admin",
  "/admin/profile",
  "/admin/skills",
  "/admin/services",
  "/admin/projects",
  "/admin/leads",
  "/admin/chats",
  "/admin/integrations",
  "/admin/ai",
  "/admin/personalization",
  "/admin/analytics",
  "/admin/settings",
];

const VARIANTS = [
  { name: "desktop light", viewport: { width: 1440, height: 900 }, colorScheme: "light" },
  { name: "desktop dark", viewport: { width: 1440, height: 900 }, colorScheme: "dark" },
  { name: "mobile light", viewport: { width: 390, height: 844 }, colorScheme: "light" },
  { name: "mobile dark", viewport: { width: 390, height: 844 }, colorScheme: "dark" },
] as const;

/** English texts have other lengths, so one wide and one narrow screen are checked too. */
const ENGLISH_VARIANTS = ["desktop light", "mobile dark"];

// Console errors (hydration, CSP, 404s) are asserted by the consoleErrors fixture.
for (const variant of VARIANTS) {
  test.describe(variant.name, () => {
    // Reduced motion shows every section at full opacity, which the contrast check needs.
    test.use({
      viewport: variant.viewport,
      colorScheme: variant.colorScheme,
      contextOptions: { reducedMotion: "reduce" },
    });

    for (const route of PUBLIC_ROUTES) {
      test(`${route} renders cleanly`, async ({ page }) => {
        const response = await page.goto(route);
        expect(response?.status()).toBe(200);
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
        await page.waitForLoadState("networkidle");
        await expectNoHorizontalOverflow(page);
        await expectAccessible(page);
      });
    }

    test("an unknown page renders cleanly", async ({ page, consoleErrors }) => {
      const response = await page.goto("/tidak-ada");
      expect(response?.status()).toBe(404);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Halaman tidak ditemukan");
      await expectAccessible(page);
      // The browser logs the 404 of the page itself.
      consoleErrors.splice(0);
    });

    test("every admin page renders cleanly", async ({ adminPage: page }) => {
      for (const route of ADMIN_ROUTES) {
        const response = await page.goto(route);
        expect(response?.status(), route).toBe(200);
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
        await page.waitForLoadState("networkidle");
        await expectNoHorizontalOverflow(page);
        await expectAccessible(page);
      }
    });

    test("buttons stay readable under the mouse", async ({ page }) => {
      await page.goto("/login");
      await page.getByRole("button", { name: "Masuk" }).hover();
      await expectAccessible(page);
      await login(page);
      await page.goto("/admin/personalization");
      for (const button of ["Perbarui data", "Hapus data"]) {
        await page.getByRole("button", { name: button }).hover();
        await expectAccessible(page);
      }
      await page.goto("/");
      for (const button of ["Tanya", "Berapa harga layanannya?", "Riwayat"]) {
        await page.getByRole("button", { name: button, exact: true }).hover();
        await expectAccessible(page);
      }
    });

    test("what opens inside the admin pages renders cleanly", async ({ adminPage: page, consoleErrors }) => {
      for (const [route, button] of [["/admin/services", "Tambah layanan"], ["/admin/projects", "Tambah proyek"], ["/admin/skills", /^Edit /]] as const) {
        await page.goto(route);
        await page.getByRole("button", { name: button }).first().click();
        await expect(page.getByRole("textbox").first()).toBeVisible();
        await expectNoHorizontalOverflow(page);
        await expectAccessible(page);
      }
      for (const route of ["/admin/services", "/admin/projects", "/admin/skills", "/admin/leads"]) {
        await page.goto(route);
        await page.getByRole("checkbox", { name: /^Pilih (?!semua)/ }).first().press("Space");
        await expect(page.getByRole("toolbar")).toContainText("1 dipilih");
        await expectNoHorizontalOverflow(page);
        await expectAccessible(page);
      }
      await page.getByRole("button", { name: "Hapus yang dipilih" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expectAccessible(page);
      await answer(page, "Hapus");
      await expect(page.getByText("Lead dihapus.").or(page.getByText("1 lead dihapus."))).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await expectAccessible(page);

      await page.request.post(`${API_BASE_URL}/api/v1/chat`, {
        headers: { "X-Visitor-Token": "a".repeat(43) },
        data: { question: "Berapa harga website?" },
      });
      await page.goto("/admin/chats");
      await page.getByRole("main").getByRole("listitem").getByRole("link").first().click();
      await expect(page.getByRole("button", { name: "Hapus percakapan" })).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await expectAccessible(page);

      await page.goto("/admin/tidak-ada");
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expectAccessible(page);
      consoleErrors.splice(0); // the 404 itself
    });

    if (!ENGLISH_VARIANTS.includes(variant.name)) return;

    test("every page renders cleanly in English", async ({ page, consoleErrors }) => {
      const check = async (route: string, status = 200) => {
        const response = await page.goto(route);
        expect(response?.status(), route).toBe(status);
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
        await page.waitForLoadState("networkidle");
        await expectEnglish(page);
        await expectNoHorizontalOverflow(page);
        await expectAccessible(page);
      };
      await check("/en");
      await check("/en/does-not-exist", 404);
      consoleErrors.splice(0);

      await page.goto("/login");
      await page.getByRole("button", { name: "English" }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sign in to the admin panel");
      await check("/login");
      await check("/403");
      await login(page);
      for (const route of ADMIN_ROUTES) {
        await check(route);
      }
    });
  });
}
