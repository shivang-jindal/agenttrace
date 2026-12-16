export type Sort = "recent" | "oldest" | "cost" | "events";

export interface SessionFilterState {
  q: string;
  source: string;
  status: string;
  sort: Sort;
}

export const DEFAULT_FILTERS: SessionFilterState = { q: "", source: "", status: "", sort: "recent" };

export function hasActiveFilters(filters: SessionFilterState): boolean {
  return filters.q !== "" || filters.source !== "" || filters.status !== "" || filters.sort !== "recent";
}
