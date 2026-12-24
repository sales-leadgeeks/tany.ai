import { expect, expectNoHorizontalOverflow, test } from "./fixtures";

const PUBLIC_ROUTES = ["/", "/login"];
const ADMIN_ROUTES = [
  "/admin",
  "/admin/profile",
  "/admin/skills",
  "/admin/services",
  "/admin/projects",
  "/admin/integrations",
  "/admin/personalization",
  "/admin/analytics",
  "/admin/settings",
];

const VARIANTS = [
  { name: "desktop light", viewport: { width: 1440, height: 900 }, colorScheme: "light" },
  { name: "desktop dark", viewport: { width: 1440, height: 900 }, colorScheme: "dark" },
  { name: "mobile light", viewport: { width: 390, height: 844 }, colorScheme: "light" },
] as const;

// Console errors (hydration, CSP, 404s) are asserted by the consoleErrors fixture.
for (const variant of VARIANTS) {
  test.describe(variant.name, () => {
    test.use({ viewport: variant.viewport, colorScheme: variant.colorScheme });

    for (const route of PUBLIC_ROUTES) {
      test(`${route} renders cleanly`, async ({ page }) => {
        const response = await page.goto(route);
        expect(response?.status()).toBe(200);
        await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
        await page.waitForLoadState("networkidle");
        await expectNoHorizontalOverflow(page);
      });
    }

    test("every admin page renders cleanly", async ({ adminPage: page }) => {
      for (const route of ADMIN_ROUTES) {
        const response = await page.goto(route);
        expect(response?.status(), route).toBe(200);
        await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
        await page.waitForLoadState("networkidle");
        await expectNoHorizontalOverflow(page);
      }
    });
  });
}
