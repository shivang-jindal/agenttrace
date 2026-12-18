import type { IngestResult } from "@agenttrace/shared";

export function joinUrl(base: string, path: string): URL {
  const root = base.endsWith("/") ? base : `${base}/`;
  return new URL(path.replace(/^\//, ""), root);
}

export async function postEvents(serverUrl: string, events: unknown[]): Promise<IngestResult> {
  const response = await fetch(joinUrl(serverUrl, "/api/ingest"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ events }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`server rejected events (${response.status}): ${text.slice(0, 300)}`);
  }
  return (await response.json()) as IngestResult;
}

export async function fetchText(url: URL): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`request failed (${response.status}): ${text.slice(0, 300)}`);
  }
  return response.text();
}

export async function fetchJson<T>(url: URL): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`request failed (${response.status}): ${text.slice(0, 300)}`);
  }
  return (await response.json()) as T;
}
