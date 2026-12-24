import { render, screen, waitFor } from "@/tests/helpers/render";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";

import { LoginForm } from "./LoginForm";

const replaceMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, refresh: vi.fn() }),
}));

const loginActionMock = vi.fn();

vi.mock("./actions", () => ({
  loginAction: (formData: FormData) => loginActionMock(formData),
}));

describe("LoginForm", () => {
  it("validates email field", async () => {
    loginActionMock.mockResolvedValue({ success: false, error: "Invalid" });
    render(<LoginForm />);

    await userEvent.type(screen.getByLabelText(/email/i), "wrong");
    await userEvent.type(screen.getByLabelText("Password"), "password123");
    await userEvent.click(screen.getByRole("button", { name: /masuk/i }));

    expect(await screen.findByText(/email tidak valid/i)).toBeInTheDocument();
    expect(loginActionMock).not.toHaveBeenCalled();
  });

  it("shows server error", async () => {
    loginActionMock.mockResolvedValue({ success: false, error: "Email atau password salah." });
    render(<LoginForm />);

    await userEvent.type(screen.getByLabelText(/email/i), "admin@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "test-password-123");
    await userEvent.click(screen.getByRole("button", { name: /masuk/i }));

    await waitFor(() => {
      expect(loginActionMock).toHaveBeenCalled();
    });

    expect(await screen.findByText(/email atau password salah/i)).toBeInTheDocument();
  });

  it("returns to the requested page after signing in", async () => {
    loginActionMock.mockResolvedValue({ success: true, data: null });
    render(<LoginForm nextPath="/admin/leads?page=2" />);

    await userEvent.type(screen.getByLabelText("Email"), "admin@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "test-password-123");
    await userEvent.click(screen.getByRole("button", { name: "Masuk" }));

    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith("/admin/leads?page=2"));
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
