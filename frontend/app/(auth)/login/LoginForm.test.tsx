import { render, screen } from "@/tests/helpers/render";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { loginAction, type LoginState } from "./actions";
import { LoginForm } from "./LoginForm";

vi.mock("./actions", () => ({ loginAction: vi.fn() }));
const action = vi.mocked(loginAction);

async function signIn(state: LoginState, nextPath?: string) {
  action.mockResolvedValue(state);
  render(<LoginForm nextPath={nextPath} />);
  await userEvent.type(screen.getByLabelText("Email"), "admin@example.com");
  await userEvent.type(screen.getByLabelText("Password"), "test-password-123");
  await userEvent.click(screen.getByRole("button", { name: "Masuk" }));
  return Object.fromEntries(action.mock.calls[0][1]);
}

describe("LoginForm", () => {
  beforeEach(() => vi.clearAllMocks());

  it("submits the account and the page to return to", async () => {
    expect(await signIn(null, "/admin/leads?page=2")).toEqual({
      email: "admin@example.com",
      password: "test-password-123",
      next: "/admin/leads?page=2",
    });
  });

  it("shows why signing in failed and keeps the email, but not the password", async () => {
    await signIn({ error: "Email atau password salah.", email: "admin@example.com" });
    expect(await screen.findByText("Email atau password salah.")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveValue("admin@example.com");
    expect(screen.getByLabelText("Password")).toHaveValue("");
  });

  it("connects a problem to its field", async () => {
    await signIn({ error: "Periksa kembali data yang diisi.", fieldErrors: { email: "Format email tidak valid" }, email: "x" });
    expect(await screen.findByText("Format email tidak valid")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveAccessibleDescription("Format email tidak valid");
    expect(screen.getByLabelText("Password")).not.toHaveAttribute("aria-invalid");
  });

  it("can show and hide the password", async () => {
    render(<LoginForm />);
    const input = screen.getByLabelText("Password");
    expect(input).toHaveAttribute("type", "password");
    await userEvent.click(screen.getByRole("button", { name: "Tampilkan password" }));
    expect(input).toHaveAttribute("type", "text");
    await userEvent.click(screen.getByRole("button", { name: "Sembunyikan password" }));
    expect(input).toHaveAttribute("type", "password");
  });
});
