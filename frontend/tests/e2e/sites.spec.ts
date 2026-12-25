import { expect, expectAccessible, expectEnglish, expectNoHorizontalOverflow, login, SITES_PORT, test } from "./fixtures";

const SITE = `localhost:${SITES_PORT}`;
const BUDI = `budi.localhost:${SITES_PORT}`;

test.describe("with several sites", () => {
  test.use({ baseURL: `http://${SITE}` });

  test("a new site has its own address and content", async ({ page, consoleErrors }) => {
    await login(page);
    await page.getByRole("navigation", { name: "Menu admin" }).getByRole("link", { name: "Situs" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Situs");
    await page.reload(); // axe would measure the colours of the menu while they fade
    await expectAccessible(page);

    await page.getByRole("button", { name: "Tambah situs" }).click();
    await page.getByRole("button", { name: "Buat situs" }).click();
    await expect(page.getByText("Wajib diisi").first()).toBeVisible();
    await page.getByLabel("Nama pemilik").fill("Budi");
    await page.getByRole("textbox", { name: "Domain 1" }).fill("bukan domain");
    await page.getByLabel("Email admin").fill("budi@example.com");
    await page.getByLabel(/^Password sementara/).fill("password-1234");
    await page.getByRole("button", { name: "Buat situs" }).click();
    await expect(page.getByText("Isi dengan nama domain")).toBeVisible();
    await expectAccessible(page);
    await page.getByRole("textbox", { name: "Domain 1" }).fill(BUDI);
    await page.getByRole("button", { name: "Buat situs" }).click();
    await expect(page.getByText("Terlalu mudah ditebak")).toBeVisible();
    await page.getByLabel(/^Password sementara/).fill("sungai hutan biru 8");
    await page.getByRole("button", { name: "Buat situs" }).click();
    await expect(page.getByText("Situs dibuat.")).toBeVisible();
    await expect(page.getByText("Admin: budi@example.com")).toBeVisible();

    await page.goto(`http://${BUDI}/`);
    await expect(page).toHaveTitle("Budi");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Budi");
    // Search engines get the address of this site, not of the installation.
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `http://${BUDI}`);
    await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveAttribute("href", `http://${BUDI}/en`);
    expect(await page.evaluate(() => fetch("/sitemap.xml").then((response) => response.text()))).toContain(`<loc>http://${BUDI}/</loc>`);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tanya Admin");

    await page.goto("/admin/sites");
    await page.getByRole("button", { name: "Ubah: Budi" }).click();
    await page.getByLabel("Nama pemilik").fill("Budi Santoso");
    await page.getByRole("button", { name: "Simpan" }).click();
    await expect(page.getByRole("heading", { name: "Budi Santoso" })).toBeVisible();
    await page.getByRole("button", { name: "Hapus: Budi Santoso" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Nama situs").fill("Budi"); // not the full name
    await expect(dialog.getByRole("button", { name: "Hapus" })).toBeDisabled();
    await dialog.getByLabel("Nama situs").fill("Budi Santoso");
    await dialog.getByRole("button", { name: "Hapus" }).click();
    await expect(page.getByText("Situs dihapus.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Budi Santoso" })).toHaveCount(0);
    // The web server still had a copy of it.
    expect((await page.goto(`http://${BUDI}/`))?.status()).toBe(404);
    consoleErrors.splice(0);
  });

  test("the admin of one site does not see the installation", async ({ page, mockState }) => {
    await mockState({ role: "tenant_admin" });
    await login(page);
    const menu = page.getByRole("navigation", { name: "Menu admin" });
    await expect(menu.getByRole("link", { name: "Layanan" })).toBeVisible();
    await expect(menu.getByRole("link", { name: /Situs|Pengaturan AI/ })).toHaveCount(0);
    for (const path of ["/admin/sites", "/admin/ai"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Akses ditolak");
    }
    await page.goto("/admin/analytics");
    await expect(page.getByRole("heading", { name: "Token dan biaya AI" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ganti model" })).toHaveCount(0);
  });

  test("a domain without a site is not found", async ({ page, consoleErrors }) => {
    const response = await page.goto(`http://unknown.localhost:${SITES_PORT}/`);
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Halaman tidak ditemukan");
    consoleErrors.splice(0);
  });

  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    test(`the page works at ${viewport.width}px and in English`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await login(page);
      await page.context().addCookies([{ name: "ta_locale", value: "en", url: `http://${SITE}` }]);
      await page.goto("/admin/sites");
      await page.getByRole("button", { name: "Add a site" }).click();
      await expectEnglish(page);
      await expectNoHorizontalOverflow(page);
      await expectAccessible(page);
    });
  }
});

test("an installation with one site has no page for sites", async ({ adminPage: page }) => {
  await expect(page.getByRole("link", { name: "Situs", exact: true })).toHaveCount(0);
  await page.goto("/admin/sites");
  await expect(page.getByRole("heading", { name: "Data tidak ditemukan" })).toBeVisible();
});
