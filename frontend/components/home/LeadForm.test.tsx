import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { LeadForm } from "./LeadForm";

function mockApi(response: Response) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function fillAndSend() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText(/^Nama/), "Budi");
  await user.type(screen.getByLabelText(/^Email/), "budi@example.com");
  await user.type(screen.getByLabelText(/^Pesan/), "Saya butuh chatbot.");
  await user.click(screen.getByRole("button", { name: "Kirim pesan" }));
}

describe("LeadForm", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends the message and empties the form", async () => {
    const fetchMock = mockApi(Response.json({ data: { status: "received" } }, { status: 201 }));
    render(<LeadForm />);
    await fillAndSend();

    expect(await screen.findByText(/Pesan Anda sudah kami terima/)).toBeTruthy();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/v1\/leads$/);
    expect(JSON.parse(init.body)).toEqual({
      name: "Budi",
      email: "budi@example.com",
      message: "Saya butuh chatbot.",
      website: "",
    });
    expect((screen.getByLabelText(/^Pesan/) as HTMLTextAreaElement).value).toBe("");
  });

  it("explains what is wrong before sending anything", async () => {
    const fetchMock = mockApi(new Response());
    render(<LeadForm />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Kirim pesan" }));

    expect(await screen.findByText("Nama minimal 2 karakter")).toBeTruthy();
    expect(screen.getByText("Email wajib diisi")).toBeTruthy();
    expect(screen.getByLabelText(/^Nama/)).toBe(document.activeElement);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows errors from the API next to the field", async () => {
    mockApi(
      Response.json(
        { error: { code: "VALIDATION_ERROR", message: "invalid lead", details: { email: "must be a valid email address" } } },
        { status: 400 },
      ),
    );
    render(<LeadForm />);
    await fillAndSend();
    expect(await screen.findByText("Format email tidak valid")).toBeTruthy();
    expect(screen.getByLabelText(/^Email/)).toBe(document.activeElement);
  });

  it("keeps the message when the connection fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    render(<LeadForm />);
    await fillAndSend();
    expect(await screen.findByText(/Pesan gagal terkirim/)).toBeTruthy();
    expect((screen.getByLabelText(/^Pesan/) as HTMLTextAreaElement).value).toBe("Saya butuh chatbot.");
  });
});
