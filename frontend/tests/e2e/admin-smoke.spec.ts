import { answer, expect, login, test } from "./fixtures";

test("skills can be added, reordered, renamed, searched and deleted", async ({ adminPage: page }) => {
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
  await answer(page, "Hapus");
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
  await answer(page, "Hapus");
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

  await page.getByRole("link", { name: "Keahlian" }).click();
  await answer(page, "Lanjut mengedit");
  await expect(page).toHaveURL(/\/admin\/profile/);
  await expect(page.getByLabel("Lokasi")).toHaveValue("Bandung");

  await page.getByRole("link", { name: "Keahlian" }).click();
  await answer(page, "Tinggalkan");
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

  await adminPage.goto("/admin/chats");
  await adminPage.getByRole("link", { name: /Apakah bisa cicilan/ }).click();
  await expect(adminPage.locator("strong", { hasText: "Layanan aktif" })).toBeVisible();
  await adminPage.getByRole("button", { name: "Hapus percakapan" }).click();
  await answer(adminPage, "Hapus");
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

test("another AI model can be tested, saved and taken back", async ({ adminPage: page }) => {
  await page.goto("/admin/ai");
  await expect(page.getByText("Saat ini memakai pengaturan dari server.")).toBeVisible();
  await expect(page.getByLabel("Penyedia", { exact: false }).first().locator("option", { hasText: "Ollama" })).toBeDisabled();

  await page.getByRole("combobox", { name: "Penyedia", exact: true }).selectOption("openai");
  const model = page.getByRole("textbox", { name: "Model", exact: true });
  await expect(model).toHaveValue("gpt-6-luna");
  // The selected provider is no backup for itself, the previous one can be.
  await expect(page.getByRole("switch", { name: /OpenAI/ })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: /Anthropic/ })).toBeChecked();
  await expect(page.getByRole("switch", { name: /Gemini/ })).not.toBeChecked();

  // Tests use what is on the page, saved or not.
  await model.fill("model-salah");
  await page.getByRole("button", { name: "Kirim uji coba" }).click();
  await expect(page.getByText("Model tidak ditemukan.")).toContainText("model model-salah not found");
  await model.fill("gpt-6.2-sol");
  await page.getByRole("button", { name: "Kirim uji coba" }).click();
  await expect(page.getByRole("region", { name: "Jawaban uji coba" })).toContainText("Halo! Jawaban contoh");
  await expect(page.getByText("OpenAI gpt-6.2-sol")).toContainText("1,2 detik, 75 token");

  await page.getByLabel("Batas token jawaban").fill("10");
  await page.getByRole("button", { name: "Simpan perubahan" }).click();
  await expect(page.getByText("Isi angka 256–32768")).toBeVisible();
  await page.getByLabel("Batas token jawaban").fill("4096");
  await page.getByRole("button", { name: "Simpan perubahan" }).click();
  await expect(page.getByText("Pengaturan AI tersimpan dan langsung berlaku.")).toBeVisible();
  await page.reload();
  await expect(model).toHaveValue("gpt-6.2-sol");
  await expect(page.getByLabel("Batas token jawaban")).toHaveValue("4096");

  await page.getByRole("button", { name: "Kembalikan ke bawaan" }).click();
  await answer(page, "Kembalikan ke bawaan");
  await expect(model).toHaveValue("gemini-3.8-flash");
  await expect(page.getByRole("button", { name: "Kembalikan ke bawaan" })).toHaveCount(0);
});

test("a new embedding model asks for new personalization data", async ({ adminPage: page }) => {
  await page.goto("/admin/ai");
  await page.getByRole("combobox", { name: "Penyedia embedding" }).selectOption("gemini");
  await expect(page.getByRole("textbox", { name: "Model embedding" })).toHaveValue("gemini-embedding-2");
  await expect(page.getByRole("note")).toContainText("Data dari model lama tidak bisa dipakai");
  await page.getByRole("button", { name: "Simpan perubahan" }).click();
  await expect(page.getByText("Pengaturan AI tersimpan")).toBeVisible();

  await page.getByRole("link", { name: "Personalisasi" }).first().click();
  await expect(page.getByRole("note")).toContainText("Data gaya bicara perlu diperbarui.");
  await page.getByRole("button", { name: "Perbarui data" }).click();
  await expect(page.getByText("Data gaya bicara sudah diperbarui.")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("note")).toHaveCount(0);
});

test("analytics shows what the AI costs", async ({ adminPage: page }) => {
  await page.goto("/admin/analytics");
  const usage = page.getByRole("region", { name: "Token dan biaya AI" });
  await expect(usage.getByText("Perkiraan biaya", { exact: true }).first()).toBeVisible();
  await expect(usage.getByRole("region", { name: "Pemakaian per model" })).toContainText("gemini-3.8-flash");
  await expect(usage.getByRole("row", { name: /gemma4/ })).toContainText("Harga tidak diketahui");
  await usage.getByText("Lihat biaya harian per penyedia").click();
  await expect(usage.getByRole("region", { name: "Biaya harian per penyedia" }).getByRole("row")).toHaveCount(8);

  await page.getByRole("combobox", { name: "Penyedia AI" }).selectOption("openai");
  await expect(usage.getByRole("row", { name: /gemini-3.8-flash/ })).toHaveCount(0);
  await expect(usage.getByRole("row", { name: /gpt-6-luna/ })).toBeVisible();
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
  await page.goto("/admin/settings");
  await page.getByRole("button", { name: "Keluar dari semua perangkat" }).click();
  await answer(page, "Keluar dari semua perangkat");
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login/);
});

test("the buttons of a table row stay on one line", async ({ adminPage: page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const route of ["/admin/skills", "/admin/services", "/admin/projects"]) {
    await page.goto(route);
    const buttons = page.getByRole("row").nth(1).getByRole("button", { name: /^(Pindahkan|Edit|Hapus)/ });
    // The table comes after the page, and evaluateAll does not wait for it.
    await expect(buttons, route).toHaveCount(4);
    const boxes = await buttons.evaluateAll((all) => all.map((button) => button.getBoundingClientRect().top));
    expect(new Set(boxes).size, route).toBe(1);
  }
});
