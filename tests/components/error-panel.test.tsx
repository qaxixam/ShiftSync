// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ErrorPanel } from "@/components/error-panel";
import { ErrorNote, Field } from "@/components/ui";

describe("ErrorPanel", () => {
  it("says what happened and offers a way out", () => {
    render(<ErrorPanel title="This page hit a problem" body="Try again in a moment." />);
    expect(screen.getByRole("alert")).toHaveTextContent("This page hit a problem");
    expect(screen.getByText("Try again in a moment.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Today" })).toHaveAttribute("href", "/today");
  });

  it("shows the reference code only when there is one", () => {
    const { rerender } = render(<ErrorPanel title="t" body="b" />);
    expect(screen.queryByText(/Reference:/)).not.toBeInTheDocument();
    rerender(<ErrorPanel title="t" body="b" digest="abc123" />);
    expect(screen.getByText("abc123")).toBeInTheDocument();
  });

  it("calls retry when Try Again is pressed, and hides the button when there is no retry", async () => {
    const retry = vi.fn();
    const { rerender } = render(<ErrorPanel title="t" body="b" onRetry={retry} />);
    await userEvent.click(screen.getByRole("button", { name: "Try Again" }));
    expect(retry).toHaveBeenCalledTimes(1);
    rerender(<ErrorPanel title="t" body="b" />);
    expect(screen.queryByRole("button", { name: "Try Again" })).not.toBeInTheDocument();
  });
});

describe("ErrorNote", () => {
  it("shows the error's message and moves focus to itself so it is noticed", () => {
    render(<ErrorNote error={new Error("Invalid email or password")} />);
    const note = screen.getByRole("alert");
    expect(note).toHaveTextContent("Invalid email or password");
    expect(note).toHaveFocus();
  });

  it("uses a plain sentence for something that is not an Error", () => {
    render(<ErrorNote error="boom" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong. Try again.");
  });
});

describe("Field", () => {
  it("shows an error under the input, in place of the hint", () => {
    render(
      <Field label="Email" name="email" error="Enter an email." hint="We never share it.">
        <input name="email" />
      </Field>,
    );
    expect(screen.getByText("Enter an email.")).toHaveAttribute("id", "email-error");
    expect(screen.queryByText("We never share it.")).not.toBeInTheDocument();
  });

  it("shows the hint when there is no error, and labels the input", () => {
    render(
      <Field label="Email" name="email" hint="We never share it.">
        <input name="email" />
      </Field>,
    );
    expect(screen.getByText("We never share it.")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
  });
});
