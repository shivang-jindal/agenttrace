import type {
  EventType,
  EventView,
  FileChangeView,
  Paginated,
  SearchHit,
  SessionDetail,
  SessionSummary,
  SpanView,
  StatsView,
} from "@agenttrace/shared";

const BASE = import.meta.env.VITE_API_BASE ?? "";

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request<T>(path: string, signal?: AbortSignal, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, { signal, headers: { accept: "application/json" }, ...init });
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = (await response.json()) as { error?: { message?: string } };
      if (body.error?.message) message = body.error.message;
    } catch {
      // Non-JSON error body.
    }
    throw new ApiError(response.status, message);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export interface SessionFilters {
  q?: string;
  source?: string;
  status?: string;
  sort?: string;
  limit?: number;
  offset?: number;
}

function toQuery(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

export function listSessions(filters: SessionFilters = {}, signal?: AbortSignal): Promise<Paginated<SessionSummary>> {
  return request(`/api/sessions${toQuery({ ...filters })}`, signal);
}

export function getSession(id: string, signal?: AbortSignal): Promise<SessionDetail> {
  return request(`/api/sessions/${encodeURIComponent(id)}`, signal);
}

/** Delete a session and (via cascade) all of its events, spans and file changes. */
export function deleteSession(id: string): Promise<void> {
  return request<void>(`/api/sessions/${encodeURIComponent(id)}`, undefined, { method: "DELETE" });
}

export function getEvents(
  id: string,
  filters: { type?: EventType | ""; q?: string; limit?: number; offset?: number } = {},
  signal?: AbortSignal,
): Promise<Paginated<EventView>> {
  return request(`/api/sessions/${encodeURIComponent(id)}/events${toQuery({ ...filters })}`, signal);
}

export function getSpans(id: string, signal?: AbortSignal): Promise<{ items: SpanView[] }> {
  return request(`/api/sessions/${encodeURIComponent(id)}/spans`, signal);
}

export function getFiles(id: string, signal?: AbortSignal): Promise<{ items: FileChangeView[] }> {
  return request(`/api/sessions/${encodeURIComponent(id)}/files`, signal);
}

export function searchEvents(q: string, signal?: AbortSignal): Promise<Paginated<SearchHit>> {
  return request(`/api/search${toQuery({ q, limit: 20 })}`, signal);
}

export function getStats(signal?: AbortSignal): Promise<StatsView> {
  return request("/api/stats", signal);
}

export function exportUrl(id: string, format: "json" | "markdown" | "html"): string {
  return `${BASE}/api/sessions/${encodeURIComponent(id)}/export?format=${format}`;
}
