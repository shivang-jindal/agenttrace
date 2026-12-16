import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SessionList } from "../src/components/SessionList.tsx";
import { secondSession, session } from "./fixtures.ts";

describe("SessionList", () => {
  it("renders sessions and marks the selected one", () => {
    render(<SessionList sessions={[session, secondSession]} selectedId="ses_1" onSelect={() => {}} />);
    expect(screen.getByRole("button", { name: /Demo session/ }).getAttribute("aria-current")).toBe("true");
    expect(screen.getByRole("button", { name: /Second session/ }).getAttribute("aria-current")).toBeNull();
  });

  it("calls onSelect when a session is clicked", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<SessionList sessions={[session, secondSession]} selectedId={null} onSelect={onSelect} />);
    await user.click(screen.getByRole("button", { name: /Second session/ }));
    expect(onSelect).toHaveBeenCalledWith("ses_2");
  });

  it("shows an empty state", () => {
    render(<SessionList sessions={[]} selectedId={null} onSelect={() => {}} />);
    expect(screen.getByText("No sessions yet")).toBeTruthy();
  });
});
