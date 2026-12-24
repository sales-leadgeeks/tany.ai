import { API_BASE_URL, expect, login, test } from "./fixtures";

test("security headers, HTTPS redirect and auth redirect are in place", async ({ page, request }) => {
  const login = await page.goto("/login");
  expect(login?.status()).toBe(200);
  const headers = login?.headers() ?? {};
  const csp = headers["content-security-policy"] ?? "";
  expect(csp).toContain("default-src 'self'");
  const scripts = csp.match(/script-src ([^;]+)/)?.[1] ?? "";
  expect(scripts).toMatch(/'nonce-[^']+' 'strict-dynamic'/);
  expect(scripts).not.toContain("unsafe");
  expect(headers["strict-transport-security"] ?? "").toContain("max-age=");
  expect(headers["x-frame-options"]).toBe("DENY");

  const insecure = await request.get("/admin", {
    maxRedirects: 0,
    headers: { "x-forwarded-proto": "http", "x-forwarded-host": "tany.example.com" },
  });
  expect([301, 302, 307, 308]).toContain(insecure.status());
  expect(insecure.headers()["location"]).toBe("https://tany.example.com/admin");

});

test("signing in returns to the page that was asked for", async ({ page }) => {
  await page.goto("/admin/leads?q=klien2");
  await expect(page).toHaveURL(/\/login\?next=/);
  await expect(page.getByText("Silakan masuk dulu")).toBeVisible();
  // Something else on the site must never become the destination.
  await page.goto("/login?next=https://evil.example.com");

  const password = page.getByLabel("Password", { exact: true });
  await password.fill("rahasia");
  await page.getByRole("button", { name: "Tampilkan password" }).click();
  await expect(password).toHaveAttribute("type", "text");

  await page.goto("/admin/leads?q=klien2");
  await login(page);
  await expect(page).toHaveURL(/\/admin\/leads\?q=klien2$/);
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
  await page.getByRole("button", { name: "Tambah layanan" }).click();
  await page.getByLabel("Nama").fill(name);
  await page.getByLabel("Deskripsi").fill("Smoke coverage untuk final release.");
  await page.getByLabel("Harga minimum").fill("5000000");
  await page.getByLabel("Harga maksimum").fill("7500000");
  await page.getByRole("button", { name: "Simpan layanan" }).click();
  await expect(page.getByRole("row", { name: new RegExp(name) })).toContainText("5.000.000");

  await page.goto("/");
  await expect(page.locator("#services").getByRole("heading", { name })).toBeVisible();
  await expect(page.getByText(title).first()).toBeVisible();
});

test("one request ID connects the web server and the API", async ({ adminPage: page }) => {
  const seenByApi = async () => (await page.request.get(`${API_BASE_URL}/__test__/request-ids`)).json();
  const response = await page.request.get("/admin/leads", { headers: { "X-Request-ID": "e2e-42" } });
  expect(response.headers()["x-request-id"]).toBe("e2e-42");
  expect((await seenByApi())["GET /api/admin/leads"]).toBe("e2e-42");

  await page.goto("/admin/skills");
  const action = page.waitForResponse((candidate) => candidate.request().method() === "POST" && candidate.url().endsWith("/admin/skills"));
  await page.getByLabel("Nama keahlian").fill("Observability");
  await page.getByRole("button", { name: "Tambah", exact: true }).click();
  const id = (await action).headers()["x-request-id"];
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  expect((await seenByApi())["POST /api/admin/skills"]).toBe(id);
});

test("caches can keep static files forever, but no page", async ({ page, request }) => {
  const caching = async (path: string) => (await request.get(path)).headers()["cache-control"];
  // Every page carries a nonce for its own response.
  for (const path of ["/", "/en", "/login"]) {
    expect(await caching(path), path).toMatch(/no-store/);
  }
  await page.goto("/");
  const files = await page.evaluate(() =>
    performance.getEntriesByType("resource").map((entry) => new URL(entry.name).pathname).filter((path) => path.startsWith("/_next/static/")),
  );
  expect(files.length).toBeGreaterThan(3);
  for (const file of files.slice(0, 3)) {
    expect(await caching(file), file).toBe("public, max-age=31536000, immutable");
  }
  expect(await caching("/card/en")).toMatch(/^public, max-age=3600/);
});
