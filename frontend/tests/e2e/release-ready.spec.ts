import { expect, test } from "./fixtures";

test("security headers, HTTPS redirect and auth redirect are in place", async ({ page, request }) => {
  const login = await page.goto("/login");
  expect(login?.status()).toBe(200);
  const headers = login?.headers() ?? {};
  expect(headers["content-security-policy"] ?? "").toContain("default-src 'self'");
  expect(headers["strict-transport-security"] ?? "").toContain("max-age=");
  expect(headers["x-frame-options"]).toBe("DENY");

  const insecure = await request.get("/admin", {
    maxRedirects: 0,
    headers: { "x-forwarded-proto": "http", "x-forwarded-host": "tany.example.com" },
  });
  expect([301, 302, 307, 308]).toContain(insecure.status());
  expect(insecure.headers()["location"]).toBe("https://tany.example.com/admin");

  await page.goto("/admin/services");
  await expect(page).toHaveURL(/\/login/);
});

test("profile and service changes reach the dashboard and the public site", async ({ adminPage: page }) => {
  const title = `Head of Delivery ${Date.now()}`;
  await page.goto("/admin/profile");
  await page.getByLabel("Jabatan").fill(title);
  await page.getByRole("button", { name: "Simpan perubahan" }).click();
  await expect(page.getByRole("button", { name: "Simpan perubahan" })).toBeDisabled();

  await page.goto("/admin");
  await expect(page.locator("dd", { hasText: title })).toBeVisible();

  const name = `Release QA ${Date.now()}`;
  await page.goto("/admin/services");
  await page.getByRole("button", { name: "Tambah Layanan" }).click();
  await page.getByLabel("Nama", { exact: true }).fill(name);
  await page.getByLabel("Deskripsi").fill("Smoke coverage untuk final release.");
  await page.getByLabel("Harga Minimum").fill("5000000");
  await page.getByLabel("Harga Maksimum").fill("7500000");
  await page.getByRole("button", { name: "Simpan layanan" }).click();
  await expect(page.getByRole("row", { name: new RegExp(name) })).toContainText("5.000.000");

  await page.goto("/");
  await expect(page.locator("#services").getByRole("heading", { name })).toBeVisible();
  await expect(page.getByText(title).first()).toBeVisible();
});
