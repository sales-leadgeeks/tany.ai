import userEvent, { type UserEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { act, answer, renderWithToasts as render, screen, waitFor, within } from "@/tests/helpers/render";
import type { ActionResult } from "@/lib/action-result";
import type { Project, Service, Skill } from "@/lib/types/admin";

import { ProjectsManager } from "../ProjectsManager";
import { ServicesManager } from "../ServicesManager";
import { SkillsManager } from "../SkillsManager";
import { ToastProvider } from "../ToastProvider";

const ok = <T,>(data: T, message?: string): ActionResult<T> => ({ success: true, data, message });
const failed: ActionResult<never> = { success: false, error: "Server menolak." };

const skill = (id: string, name: string, order: number): Skill => ({ id, name, order });
const service = (id: string, changes: Partial<Service> = {}): Service => ({
  id, name: `Layanan ${id}`, description: "", price_min: null, price_max: null, currency: "IDR", duration_label: "", is_active: true, order: 0, ...changes,
});
const project = (id: string, changes: Partial<Project> = {}): Project => ({
  id, title: `Proyek ${id}`, description: "", tech_stack: [], image_url: "", project_url: "", category: "", duration_label: "", price_label: "", budget_label: "", order: 0, is_featured: false, ...changes,
});

const button = (name: string | RegExp) => screen.getByRole("button", { name });
/** Clicks a button once it can be clicked. While something is being saved, it cannot. */
async function press(user: UserEvent, name: string | RegExp) {
  await waitFor(() => {
    expect(button(name)).toBeEnabled();
    // Buttons that would lose the focus are not disabled while they are busy, they only say so.
    expect(button(name)).not.toHaveAttribute("aria-disabled", "true");
  });
  await user.click(button(name));
}
/** The names in the order in which the table shows them. */
const order = () => screen.getAllByRole("button", { name: /^Edit / }).map((element) => element.getAttribute("aria-label")?.replace("Edit ", ""));

describe("SkillsManager", () => {
  function setup() {
    const actions = {
      createSkill: vi.fn(async ({ name }: { name: string }) => ok(skill("new", name, 3), "Keahlian ditambahkan.")),
      updateSkill: vi.fn(async ({ id, values }: { id: string; values: { name: string } }) => ok(skill(id, values.name, 0))),
      deleteSkill: vi.fn(async (): Promise<ActionResult<null>> => ok(null)),
      reorderSkill: vi.fn(async (): Promise<ActionResult<null>> => ok(null)),
    };
    render(<SkillsManager initialSkills={[skill("1", "Go", 0), skill("2", "React", 1), skill("3", "Figma", 2)]} {...actions} />);
    return { actions, user: userEvent.setup() };
  }

  it("adds a skill at the end and empties the field for the next one", async () => {
    const { actions, user } = setup();
    const field = screen.getByLabelText(/Nama keahlian/);
    await user.type(field, "Postgres{Enter}");
    expect(await screen.findByText("Keahlian ditambahkan.")).toBeInTheDocument();
    expect(actions.createSkill).toHaveBeenCalledWith({ name: "Postgres" });
    expect(order()).toEqual(["Go", "React", "Figma", "Postgres"]);
    expect(field).toHaveValue("");
  });

  it("does not send an empty name", async () => {
    const { actions, user } = setup();
    await press(user, "Tambah");
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(actions.createSkill).not.toHaveBeenCalled();
  });

  it("renames in place, and can be cancelled", async () => {
    const { actions, user } = setup();
    await press(user, "Edit React");
    await press(user, "Batal");
    await press(user, "Edit React");
    const field = screen.getByLabelText("Nama baru untuk React");
    await user.clear(field);
    await user.type(field, "React 19{Enter}");
    await waitFor(() => expect(order()).toEqual(["Go", "React 19", "Figma"]));
    expect(actions.updateSkill).toHaveBeenCalledExactlyOnceWith({ id: "2", values: { name: "React 19" } });
  });

  it("deletes only after a confirmation, and keeps the skill when the server refuses", async () => {
    const { actions, user } = setup();
    await press(user, "Hapus Go");
    expect(screen.getByRole("dialog", { name: 'Hapus keahlian "Go"?' })).toHaveAccessibleDescription(/tidak bisa dibatalkan/);
    await answer(user, false);
    expect(actions.deleteSkill).not.toHaveBeenCalled();

    actions.deleteSkill.mockResolvedValueOnce(failed);
    await press(user, "Hapus Go");
    await answer(user, true);
    expect(await screen.findByText("Server menolak.")).toBeInTheDocument();
    expect(order()).toEqual(["Go", "React", "Figma"]);

    await press(user, "Hapus Go");
    await answer(user, true);
    await waitFor(() => expect(order()).toEqual(["React", "Figma"]));
  });

  it("saves a new order at once", async () => {
    const { actions, user } = setup();
    expect(button("Pindahkan Go ke atas")).toHaveAttribute("aria-disabled", "true");
    expect(button("Pindahkan Figma ke bawah")).toHaveAttribute("aria-disabled", "true");
    await press(user, "Pindahkan Figma ke atas");
    await waitFor(() => expect(order()).toEqual(["Go", "Figma", "React"]));
    expect(actions.reorderSkill).toHaveBeenCalledWith({
      items: [{ id: "1", order: 0 }, { id: "3", order: 1 }, { id: "2", order: 2 }],
    });
  });

  it("keeps the keyboard where it was: after moving, renaming and deleting", async () => {
    const { user } = setup();
    button("Pindahkan Go ke bawah").focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(order()).toEqual(["React", "Go", "Figma"]));
    expect(button("Pindahkan Go ke bawah")).toHaveFocus();
    expect(screen.getByText("Go sekarang nomor 2 dari 3.")).toBeInTheDocument();

    await press(user, "Edit Go");
    await press(user, "Batal");
    expect(button("Edit Go")).toHaveFocus();

    button("Hapus Go").focus();
    await user.keyboard("{Enter}");
    await answer(user, true);
    await waitFor(() => expect(order()).toEqual(["React", "Figma"]));
    // The same control of the line that took its place.
    expect(button("Hapus Figma")).toHaveFocus();
  });

  it("goes back to the old order when saving fails", async () => {
    const { actions, user } = setup();
    actions.reorderSkill.mockResolvedValueOnce(failed);
    await press(user, "Pindahkan Go ke bawah");
    expect(await screen.findByText("Server menolak.")).toBeInTheDocument();
    expect(order()).toEqual(["Go", "React", "Figma"]);
  });

  it("does not reorder while a search hides part of the list", async () => {
    const { user } = setup();
    await user.type(screen.getByRole("searchbox", { name: "Cari keahlian" }), "a");
    await waitFor(() => expect(order()).toEqual(["React", "Figma"]));
    expect(button("Pindahkan Figma ke atas")).toHaveAttribute("aria-disabled", "true");
    expect(button("Ubah urutan Figma")).toBeDisabled();
    await user.type(screen.getByRole("searchbox", { name: "Cari keahlian" }), "zzz");
    expect(await screen.findByText("Tidak ada keahlian yang cocok")).toBeInTheDocument();
  });
});

describe("ServicesManager", () => {
  function setup() {
    const actions = {
      createService: vi.fn(async (values: object): Promise<ActionResult<Service>> => ok(service("new", values))),
      updateService: vi.fn(async ({ id, values }: { id: string; values: object }): Promise<ActionResult<Service>> => ok(service(id, values))),
      deleteService: vi.fn(async (): Promise<ActionResult<null>> => ok(null)),
      reorderService: vi.fn(async (): Promise<ActionResult<null>> => ok(null)),
      toggleService: vi.fn(async ({ id, is_active }: { id: string; is_active?: boolean }): Promise<ActionResult<Service>> => ok(service(id, { is_active }))),
    };
    render(
      <ServicesManager
        initialServices={[service("A", { price_min: 1_000_000, price_max: 5_000_000, duration_label: "2 minggu" }), service("B", { is_active: false })]}
        {...actions}
      />,
    );
    return { actions, user: userEvent.setup() };
  }

  it("creates a service with prices as numbers, and empty prices as unknown", async () => {
    const { actions, user } = setup();
    await press(user, "Tambah layanan");
    const form = within(screen.getByRole("form", { name: "Layanan baru" }));
    await user.type(form.getByLabelText(/^Nama/), "Konsultasi");
    await user.type(form.getByLabelText("Harga minimum"), "500000");
    await press(user, "Simpan layanan");
    await waitFor(() => expect(order()).toEqual(["Layanan A", "Layanan B", "Konsultasi"]));
    expect(actions.createService).toHaveBeenCalledWith(expect.objectContaining({ name: "Konsultasi", price_min: 500_000, price_max: null, is_active: true }));
  });

  it("shows what the server says next to the field and keeps the input", async () => {
    const { actions, user } = setup();
    actions.updateService.mockResolvedValueOnce({ success: false, error: "Periksa isian.", fieldErrors: { price_max: "Harus lebih besar." } });
    await press(user, "Edit Layanan A");
    const name = screen.getByLabelText(/^Nama/);
    await user.type(name, " baru");
    await press(user, "Simpan layanan");
    expect(await screen.findByText("Harus lebih besar.")).toBeInTheDocument();
    expect(screen.getByText("Periksa isian.")).toBeInTheDocument();
    expect(name).toHaveValue("Layanan A baru");
  });

  it("asks before it throws away changes", async () => {
    const { user } = setup();
    await press(user, "Edit Layanan A");
    await press(user, "Kembali ke daftar");
    expect(screen.queryByRole("dialog")).toBeNull();

    await press(user, "Edit Layanan A");
    await user.type(screen.getByLabelText("Durasi"), "!");
    await press(user, "Kembali ke daftar");
    await answer(user, false);
    expect(screen.getByLabelText("Durasi")).toHaveValue("2 minggu!");
    await press(user, "Kembali ke daftar");
    await answer(user, true);
    await waitFor(() => expect(order()).toEqual(["Layanan A", "Layanan B"]));
  });

  it("switches a service on and off, and filters by it", async () => {
    const { actions, user } = setup();
    await user.selectOptions(screen.getByLabelText("Filter status"), "inactive");
    expect(order()).toEqual(["Layanan B"]);
    await user.click(screen.getByRole("switch", { name: "Tampilkan Layanan B ke publik" }));
    expect(actions.toggleService).toHaveBeenCalledWith({ id: "B", is_active: true });
    expect(await screen.findByText("Tidak ada layanan yang cocok")).toBeInTheDocument();
  });

  it("moves the switch at once, and back when the server refuses", async () => {
    const { actions, user } = setup();
    let answer!: (result: ActionResult<Service>) => void;
    actions.toggleService.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const toggle = screen.getByRole("switch", { name: "Tampilkan Layanan A ke publik" });
    await user.click(toggle);
    expect(toggle).not.toBeChecked();
    expect(toggle).toHaveFocus();
    await act(async () => answer({ success: false, error: "Server menolak." }));
    expect(toggle).toBeChecked();
    expect(screen.getByText("Server menolak.")).toBeInTheDocument();
  });

  it("leaves the focus in the search after an edited line has come back", async () => {
    const { user } = setup();
    await press(user, "Edit Layanan A");
    await press(user, "Kembali ke daftar");
    expect(button("Edit Layanan A")).toHaveFocus();
    const search = screen.getByRole("searchbox", { name: "Cari layanan" });
    await user.type(search, "zz{Backspace}{Backspace}");
    expect(button("Edit Layanan A")).toBeInTheDocument();
    expect(search).toHaveFocus();
  });

  it("deletes a service", async () => {
    const { actions, user } = setup();
    await press(user, "Hapus Layanan A");
    await answer(user, true);
    await waitFor(() => expect(order()).toEqual(["Layanan B"]));
    expect(actions.deleteService).toHaveBeenCalledWith({ id: "A" });
  });
});

describe("several lines at once", () => {
  const tick = (name: string) => screen.getByRole("checkbox", { name });

  it("turns the filters into actions, and says once what happened", async () => {
    const toggleService = vi.fn(async ({ id, is_active }: { id: string; is_active?: boolean }): Promise<ActionResult<Service>> => ok(service(id, { is_active })));
    const user = userEvent.setup();
    render(
      <ServicesManager
        initialServices={[service("A"), service("B"), service("C", { is_active: false })]}
        createService={vi.fn()}
        updateService={vi.fn()}
        deleteService={vi.fn()}
        reorderService={vi.fn()}
        toggleService={toggleService}
      />,
    );
    const bar = screen.getByRole("toolbar", { hidden: true });
    expect(bar).toHaveAttribute("inert");
    await user.click(tick("Pilih Layanan A"));
    await user.click(tick("Pilih Layanan C"));
    expect(bar).not.toHaveAttribute("inert");
    expect(within(bar).getByText("2 dipilih")).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { hidden: true }).closest("[inert]")).not.toBeNull();

    // C is hidden already, so there is nothing to do for it.
    await user.click(within(bar).getByRole("button", { name: "Sembunyikan dari publik" }));
    expect(toggleService).toHaveBeenCalledExactlyOnceWith({ id: "A", is_active: false });
    await waitFor(() => expect(screen.getByRole("switch", { name: "Tampilkan Layanan A ke publik" })).not.toBeChecked());

    await user.click(within(bar).getByRole("button", { name: "Batalkan pilihan" }));
    expect(bar).toHaveAttribute("inert");
    // The button is gone, the keyboard goes on with the filters.
    await user.tab();
    expect(screen.getByRole("searchbox", { name: "Cari layanan" })).toHaveFocus();
  });

  it("deletes what it can, and names what it could not", async () => {
    const deleteSkill = vi.fn(async ({ id }: { id: string }): Promise<ActionResult<null>> => (id === "2" ? failed : ok(null)));
    const user = userEvent.setup();
    render(
      <SkillsManager
        initialSkills={[skill("1", "Go", 0), skill("2", "React", 1), skill("3", "Figma", 2)]}
        createSkill={vi.fn()}
        updateSkill={vi.fn()}
        reorderSkill={vi.fn()}
        deleteSkill={deleteSkill}
      />,
    );
    await user.click(screen.getAllByRole("checkbox", { name: "Pilih semua", hidden: true }).at(-1)!);
    await user.click(screen.getByRole("button", { name: "Hapus yang dipilih" }));
    expect(screen.getByRole("dialog", { name: "Hapus 3 keahlian?" })).toHaveTextContent("Go, React, dan Figma");
    await answer(user, true);
    await waitFor(() => expect(order()).toEqual(["React"]));
    expect(screen.getByText("2 keahlian dihapus.")).toBeInTheDocument();
    expect(screen.getByText("1 gagal diproses.")).toBeInTheDocument();
    expect(screen.getByText("React: Server menolak.")).toBeInTheDocument();
  });
});

describe("ProjectsManager", () => {
  function setup(projects = [project("A", { tech_stack: ["Go", "Postgres"], category: "SaaS" }), project("B")]) {
    const actions = {
      createProject: vi.fn(async (values: object): Promise<ActionResult<Project>> => ok(project("new", values))),
      updateProject: vi.fn(async ({ id, values }: { id: string; values: object }): Promise<ActionResult<Project>> => ok(project(id, values))),
      deleteProject: vi.fn(async (): Promise<ActionResult<null>> => ok(null)),
      reorderProject: vi.fn(async (): Promise<ActionResult<null>> => ok(null)),
      featureProject: vi.fn(async ({ id, is_featured }: { id: string; is_featured: boolean }) => ok(project(id, { is_featured }))),
    };
    render(
      <ToastProvider>
        <ProjectsManager initialProjects={projects} {...actions} />
      </ToastProvider>,
    );
    return { actions, user: userEvent.setup() };
  }

  it("creates the first project", async () => {
    const { actions, user } = setup([]);
    expect(screen.getByText("Belum ada proyek")).toBeInTheDocument();
    // One button above the list, one where the list would be.
    await user.click(screen.getAllByRole("button", { name: "Tambah proyek" })[1]);
    // Nothing to save yet, and then one letter, which is too short.
    expect(button("Simpan proyek")).toBeDisabled();
    await user.type(screen.getByLabelText(/^Judul/), "T");
    await press(user, "Simpan proyek");
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Judul/)).toBeInvalid();
    expect(actions.createProject).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText(/^Judul/), "oko online");
    await press(user, "Simpan proyek");
    await waitFor(() => expect(order()).toEqual(["Toko online"]));
    expect(actions.createProject).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: "Toko online", is_featured: false }));
  });

  it("finds projects by technology", async () => {
    const { user } = setup();
    await user.type(screen.getByRole("searchbox", { name: "Cari proyek" }), "postgres");
    await waitFor(() => expect(order()).toEqual(["Proyek A"]));
  });

  it("features, edits and deletes a project", async () => {
    const { actions, user } = setup();
    await user.click(screen.getByRole("switch", { name: "Jadikan Proyek B unggulan" }));
    await user.selectOptions(screen.getByLabelText("Filter unggulan"), "featured");
    await waitFor(() => expect(order()).toEqual(["Proyek B"]));
    await press(user, "Edit Proyek B");
    await user.type(screen.getByLabelText("Kategori"), "Web");
    await press(user, "Simpan proyek");
    await waitFor(() => expect(actions.updateProject).toHaveBeenCalledWith({ id: "B", values: expect.objectContaining({ category: "Web", is_featured: true }) }));
    await user.click(await screen.findByRole("button", { name: "Hapus Proyek B" }));
    await answer(user, true);
    expect(await screen.findByText("Tidak ada proyek yang cocok")).toBeInTheDocument();
  });
});
