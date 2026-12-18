import type { ReactNode } from "react";

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="state state-loading" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span>{label}…</span>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="state state-error" role="alert">
      <strong>Something went wrong</strong>
      <p>{message}</p>
      {onRetry ? (
        <button type="button" className="btn btn-secondary" onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="state state-empty">
      <strong>{title}</strong>
      {body ? <p>{body}</p> : null}
      {action}
    </div>
  );
}

/**
 * Explicit pager for capped lists. It disappears once everything is shown,
 * so a list never silently truncates.
 */
export function LoadMore({
  shown,
  total,
  loading,
  onLoad,
}: {
  shown: number;
  total: number;
  loading: boolean;
  onLoad: () => void;
}) {
  if (shown >= total) return null;
  return (
    <div className="load-more">
      <button type="button" className="btn btn-secondary btn-small" disabled={loading} onClick={onLoad}>
        {loading ? "Loading…" : `Load more (${shown} of ${total})`}
      </button>
    </div>
  );
}
