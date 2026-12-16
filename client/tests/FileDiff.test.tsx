import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { FileDiff } from "../src/components/FileDiff.tsx";
import { file } from "./fixtures.ts";

describe("FileDiff", () => {
  it("renders diff lines with add/delete styling and collapses", async () => {
    const user = userEvent.setup();
    const { container } = render(<FileDiff file={file} />);
    expect(screen.getByText("src/a.ts")).toBeTruthy();
    expect(screen.getByText("+new line")).toBeTruthy();
    expect(screen.getByText("-old line")).toBeTruthy();
    expect(container.querySelectorAll(".diff-add")).toHaveLength(1);
    expect(container.querySelectorAll(".diff-del")).toHaveLength(1);
    expect(container.querySelectorAll(".diff-hunk")).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: /src\/a\.ts/ }));
    expect(screen.queryByText("+new line")).toBeNull();
  });

  it("explains when no patch was captured", () => {
    render(<FileDiff file={{ ...file, patch: null }} />);
    expect(screen.getByText("No diff text was captured for this change.")).toBeTruthy();
  });
});
