import type { RedactionHit } from "@agenttrace/shared";

/**
 * Session-level redaction breakdown. When only a total is known (events stored
 * before per-rule details existed) it says so instead of inventing a split.
 */
export function RedactionReport({ hits, total }: { hits: RedactionHit[]; total: number }) {
  if (total === 0 && hits.length === 0) return null;

  return (
    <section className="redaction-report" aria-label="Redaction report">
      <div className="section-head">
        <h3>Redaction report</h3>
        <span className="count-pill">{total}</span>
      </div>
      {hits.length > 0 ? (
        <ul className="redaction-list">
          {hits.map((hit) => (
            <li key={hit.rule} className="redaction-item">
              <span className="redaction-label">{hit.label}</span>
              <code>{hit.rule}</code>
              <span className="redaction-count">×{hit.count}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">
          {total} value(s) were redacted, but this session predates per-rule redaction details.
        </p>
      )}
      <p className="muted redaction-note">
        Pattern-based and best-effort. Review the database and exports before sharing them.
      </p>
    </section>
  );
}
