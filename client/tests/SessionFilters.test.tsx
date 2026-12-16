import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { SessionFilters } from "../src/components/SessionFilters.tsx";
import { DEFAULT_FILTERS } from "../src/lib/filters.ts";
import type { SessionFilterState } from "../src/lib/filters.ts";

function Harness() {
  const [value, setValue] = useState<SessionFilterState>({ ...DEFAULT_FILTERS });
  return <SessionFilters value={value} onChange={setValue} />;
}

describe("SessionFilters", () => {
  it("updates search, source and clears filters", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const search = screen.getByLabelText("Search sessions") as HTMLInputElement;
    await user.type(search, "abc");
    expect(search.value).toBe("abc");

    await user.selectOptions(screen.getByLabelText("Source"), "opencode");
    expect((screen.getByLabelText("Source") as HTMLSelectElement).value).toBe("opencode");

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect((screen.getByLabelText("Search sessions") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Source") as HTMLSelectElement).value).toBe("");
    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull();
  });
});
