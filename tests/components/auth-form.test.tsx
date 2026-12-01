// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const replace = vi.fn();
const signIn = vi.fn();
const login = vi.fn();
const register = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ signIn, state: { status: "anon" } }) }));
vi.mock("@/lib/api/hooks", () => ({ login: (b: unknown) => login(b), register: (b: unknown) => register(b) }));

import { AuthForm } from "@/app/(auth)/auth-form";

const user = { _id: "u1", name: "Maya", email: "maya@x.co", role: "admin" as const };

beforeEach(() => {
  login.mockResolvedValue({ message: "ok", user });
  register.mockResolvedValue({ message: "ok", user });
});

describe("sign in form", () => {
  it("shows a message under each empty field, focuses the first, and sends nothing", async () => {
    render(<AuthForm mode="login" />);
    await userEvent.click(screen.getByRole("button", { name: "Sign In" }));

    expect(screen.getByText("Enter an email like name@company.com.")).toBeInTheDocument();
    expect(screen.getByText("Enter your password.")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveFocus();
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
    expect(login).not.toHaveBeenCalled();
  });

  it("signs in with the typed values, then goes to Today", async () => {
    render(<AuthForm mode="login" />);
    await userEvent.type(screen.getByLabelText("Email"), "maya@x.co");
    await userEvent.type(screen.getByLabelText("Password"), "secret-pass");
    await userEvent.click(screen.getByRole("button", { name: "Sign In" }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/today"));
    expect(login).toHaveBeenCalledWith({ email: "maya@x.co", password: "secret-pass" });
    expect(signIn).toHaveBeenCalledWith(user); // the user, not a token: the cookie is set by the server
  });

  it("shows the server's message when the password is wrong, and stays on the page", async () => {
    login.mockRejectedValue(new Error("Invalid email or password"));
    render(<AuthForm mode="login" />);
    await userEvent.type(screen.getByLabelText("Email"), "maya@x.co");
    await userEvent.type(screen.getByLabelText("Password"), "wrong-pass");
    await userEvent.click(screen.getByRole("button", { name: "Sign In" }));

    expect(await screen.findByText("Invalid email or password")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Sign In" })).toBeEnabled(); // can try again
  });
});

describe("create company form", () => {
  it("asks for a password of at least 8 characters", async () => {
    render(<AuthForm mode="register" />);
    await userEvent.type(screen.getByLabelText("Your Name"), "Maya");
    await userEvent.type(screen.getByLabelText("Company Name"), "Harbor");
    await userEvent.type(screen.getByLabelText("Email"), "maya@x.co");
    await userEvent.type(screen.getByLabelText("Password"), "short");
    await userEvent.click(screen.getByRole("button", { name: "Create Company" }));

    expect(screen.getByText("Use at least 8 characters.")).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();
  });

  it("registers with trimmed values", async () => {
    render(<AuthForm mode="register" />);
    await userEvent.type(screen.getByLabelText("Your Name"), "  Maya  ");
    await userEvent.type(screen.getByLabelText("Company Name"), "Harbor");
    await userEvent.type(screen.getByLabelText("Email"), "maya@x.co");
    await userEvent.type(screen.getByLabelText("Password"), "long-enough-1");
    await userEvent.click(screen.getByRole("button", { name: "Create Company" }));

    await waitFor(() => expect(register).toHaveBeenCalled());
    expect(register).toHaveBeenCalledWith({ name: "Maya", companyName: "Harbor", email: "maya@x.co", password: "long-enough-1" });
  });
});
