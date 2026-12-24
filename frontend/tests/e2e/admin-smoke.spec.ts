import { expect, login, test } from "./fixtures";

test("skills can be added, reordered, renamed, searched and deleted", async ({ adminPage: page }) => {
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto("/admin/skills");

  await page.getByLabel("Nama keahlian").fill("Playwright");
  await page.getByRole("button", { name: "Tambah" }).click();
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(3);

  await page.getByRole("button", { name: "Pindahkan Playwright ke atas" }).click();
  await expect(rows.nth(1)).toContainText("Playwright");
  await expect(page.getByRole("button", { name: "Pindahkan Playwright ke atas" })).toBeEnabled();
  // The order must survive a reload, i.e. it was saved.
  await page.reload();
  await expect(rows.nth(1)).toContainText("Playwright");

  await page.getByRole("button", { name: "Edit Playwright" }).click();
  await page.getByRole("textbox", { name: "Nama baru untuk Playwright" }).fill("Playwright E2E");
  await rows.nth(1).getByRole("button", { name: "Simpan" }).click();
  await expect(rows.nth(1)).toContainText("Playwright E2E");

  await page.getByRole("searchbox", { name: "Cari keahlian" }).fill("e2e");
  await expect(rows).toHaveCount(1);
  await page.getByRole("searchbox", { name: "Cari keahlian" }).fill("");
  await page.getByRole("button", { name: "Hapus Playwright E2E" }).click();
  await expect(rows).toHaveCount(2);
});

test("a deactivated service disappears from the public site", async ({ adminPage: page }) => {
  const name = "AI Discovery Workshop";
  await page.goto("/admin/services");
  const toggle = page.getByRole("switch", { name: `Tampilkan ${name} ke publik` });
  await expect(toggle).toBeChecked();
  // The input is visually hidden; toggle it the way a keyboard user does.
  await toggle.press("Space");
  await expect(toggle).not.toBeChecked();
  await expect(toggle).toBeEnabled();

  await page.goto("/");
  await expect(page.locator("#services").getByRole("heading", { name: "Chatbot Optimization" })).toBeVisible();
  await expect(page.getByText(name)).toHaveCount(0);
});

test("projects can be created and deleted", async ({ adminPage: page }) => {
  page.on("dialog", (dialog) => dialog.accept());
  const title = `Proyek QA ${Date.now()}`;
  await page.goto("/admin/projects");
  await page.getByRole("button", { name: "Tambah proyek" }).click();
  await page.getByRole("button", { name: "Simpan proyek" }).scrollIntoViewIfNeeded();
  await page.getByLabel("Judul").fill(title);
  await page.getByLabel("Deskripsi").fill("Dibuat oleh Playwright.");
  await page.getByRole("button", { name: "Simpan proyek" }).click();
  const row = page.getByRole("row", { name: new RegExp(title) });
  await expect(row).toBeVisible();

  await row.getByRole("button", { name: `Hapus ${title}` }).click();
  await expect(row).toHaveCount(0);
});

test("external content can be synced and hidden", async ({ adminPage: page }) => {
  await page.goto("/admin/integrations");
  await page.getByRole("button", { name: "Sinkron sekarang" }).first().click();
  await expect(page.getByText("Sinkronisasi selesai (1 item diperbarui)")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/^Synced Item/)).toBeVisible();

  const toggle = page.getByRole("switch", { name: "Atur visibilitas Mock External Project" });
  await toggle.press("Space");
  await expect(toggle).not.toBeChecked();
  await expect(toggle).toBeEnabled();
  await page.reload();
  await expect(toggle).not.toBeChecked();
});

test("unsaved profile changes are not lost by accident", async ({ adminPage: page }) => {
  await page.goto("/admin/profile");
  await page.getByLabel("Lokasi").fill("Bandung");

  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("link", { name: "Keahlian" }).click();
  await expect(page).toHaveURL(/\/admin\/profile/);
  await expect(page.getByLabel("Lokasi")).toHaveValue("Bandung");

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("link", { name: "Keahlian" }).click();
  await expect(page).toHaveURL(/\/admin\/skills/);
});

test("invalid input is explained next to the field", async ({ adminPage: page }) => {
  await page.goto("/admin/profile");
  await page.getByLabel("Email").fill("bukan-email");
  await page.getByRole("button", { name: "Simpan perubahan" }).click();
  await expect(page.getByLabel("Email")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Email")).toHaveAccessibleDescription(/Format email tidak valid/);
});

test("conversations can be read and deleted", async ({ page, adminPage }) => {
  await page.goto("/");
  await page.getByRole("textbox", { name: "Pertanyaan Anda" }).fill("Apakah bisa cicilan?");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Salin jawaban" })).toBeVisible();

  adminPage.on("dialog", (dialog) => dialog.accept());
  await adminPage.goto("/admin/chats");
  await adminPage.getByRole("link", { name: /Apakah bisa cicilan/ }).click();
  await expect(adminPage.locator("strong", { hasText: "Layanan aktif" })).toBeVisible();
  await adminPage.getByRole("button", { name: "Hapus percakapan" }).click();
  await expect(adminPage).toHaveURL(/\/admin\/chats$/);
  await expect(adminPage.getByText("Belum ada percakapan")).toBeVisible();
});

test("long lists are split into pages", async ({ adminPage: page }) => {
  await page.goto("/admin/leads");
  await expect(page.locator("main h2")).toHaveCount(20);
  await page.getByRole("button", { name: /berikutnya/i }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.locator("main h2")).toHaveCount(3);
});

test("analytics says when it is switched off", async ({ adminPage: page, mockState }) => {
  await page.goto("/admin/analytics");
  await expect(page.getByText("Analitik sedang nonaktif", { exact: false })).toHaveCount(0);
  await mockState({ analyticsEnabled: false });
  await page.reload();
  await expect(page.getByRole("note")).toContainText("ENABLE_ANALYTICS=true");
});

test("logging out ends the session", async ({ adminPage: page }) => {
  await page.getByRole("button", { name: "Keluar" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login/);
});

test("the password can be changed, and other devices are signed out", async ({ adminPage: page, browser }) => {
  const other = await browser.newPage();
  await login(other);

  await page.goto("/admin/settings");
  const change = async (current: string, next: string, repeated = next) => {
    await page.getByLabel("Password saat ini").fill(current);
    await page.getByLabel("Password baru", { exact: false }).first().fill(next);
    await page.getByLabel("Ulangi password baru").fill(repeated);
    await page.getByRole("button", { name: "Ganti password" }).click();
  };
  await change("salah-sekali", "gajah payung menari", "gajah payung");
  await expect(page.getByText("Tidak sama dengan password baru")).toBeVisible();
  await change("salah-sekali", "gajah payung menari");
  await expect(page.getByText("Password salah")).toBeVisible();
  await change(process.env.E2E_ADMIN_PASSWORD!, "my-password-2026");
  await expect(page.getByText("Terlalu mudah ditebak")).toBeVisible();
  await change(process.env.E2E_ADMIN_PASSWORD!, "gajah payung menari");
  await expect(page.getByText("Sesi di perangkat lain sudah diakhiri")).toBeVisible();

  // This device continues, the other one does not.
  await page.goto("/admin/skills");
  await expect(page.getByText("Golang")).toBeVisible();
  await other.goto("/admin/skills");
  await expect(other.getByText("Sesi Anda sudah berakhir")).toBeVisible();
  await other.close();
});

test("signing out everywhere ends this session too", async ({ adminPage: page }) => {
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto("/admin/settings");
  await page.getByRole("button", { name: "Keluar dari semua perangkat" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login/);
});
