import { expect, test } from "./fixtures";

test("skills can be added, reordered, renamed and deleted", async ({ adminPage: page }) => {
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto("/admin/skills");

  await page.getByPlaceholder("Contoh: Prompt Engineering").fill("Playwright");
  await page.getByRole("button", { name: "Tambah" }).click();
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(3);

  const added = rows.filter({ hasText: "Playwright" });
  await added.getByRole("button", { name: "Pindah ke atas" }).click();
  await expect(rows.nth(1)).toContainText("Playwright");
  // The order must survive a reload, i.e. it was saved.
  await page.reload();
  await expect(rows.nth(1)).toContainText("Playwright");

  await rows.nth(1).getByRole("button", { name: "Edit" }).click();
  await rows.nth(1).getByRole("textbox").fill("Playwright E2E");
  await rows.nth(1).getByRole("button", { name: "Simpan" }).click();
  await expect(rows.nth(1)).toContainText("Playwright E2E");

  await rows.nth(1).getByRole("button", { name: "Hapus" }).click();
  await expect(rows).toHaveCount(2);
});

test("a deactivated service disappears from the public site", async ({ adminPage: page }) => {
  const name = "AI Discovery Workshop";
  await page.goto("/admin/services");
  const toggle = page.getByRole("checkbox", { name: new RegExp(name) });
  await expect(toggle).toBeChecked();
  // The input is visually hidden; toggle it the way a keyboard user does.
  await toggle.press("Space");
  await expect(toggle).not.toBeChecked();

  await page.goto("/");
  await expect(page.locator("#services").getByRole("heading", { name: "Chatbot Optimization" })).toBeVisible();
  await expect(page.getByText(name)).toHaveCount(0);
});

test("projects can be created and deleted", async ({ adminPage: page }) => {
  page.on("dialog", (dialog) => dialog.accept());
  const title = `Proyek QA ${Date.now()}`;
  await page.goto("/admin/projects");
  await page.getByRole("button", { name: "Tambah Proyek" }).click();
  await page.getByLabel("Judul", { exact: true }).fill(title);
  await page.getByLabel("Deskripsi").fill("Dibuat oleh Playwright.");
  await page.getByRole("button", { name: "Simpan proyek" }).click();
  const row = page.getByRole("row", { name: new RegExp(title) });
  await expect(row).toBeVisible();

  await row.getByRole("button", { name: "Hapus" }).click();
  await expect(row).toHaveCount(0);
});

test("external content can be synced and hidden", async ({ adminPage: page }) => {
  await page.goto("/admin/integrations");
  await page.getByRole("button", { name: "Sinkron sekarang" }).click();
  await expect(page.getByRole("status")).toContainText("Sinkronisasi selesai (1 item diperbarui)", {
    timeout: 15_000,
  });
  await expect(page.getByText(/^Synced Item/)).toBeVisible();

  const toggle = page.getByRole("checkbox", { name: "Atur visibilitas Mock External Project" });
  await toggle.press("Space");
  await expect(toggle).not.toBeChecked();
  await page.reload();
  await expect(toggle).not.toBeChecked();
});

test("logging out ends the session", async ({ adminPage: page }) => {
  await page.getByRole("button", { name: "Keluar" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login/);
});
