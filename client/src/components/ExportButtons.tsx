import { exportUrl } from "../api.ts";

export function ExportButtons({ sessionId }: { sessionId: string }) {
  return (
    <div className="export-buttons" role="group" aria-label="Export session">
      <a className="btn btn-secondary" href={exportUrl(sessionId, "json")} download={`${sessionId}.json`}>
        Export JSON
      </a>
      <a className="btn btn-secondary" href={exportUrl(sessionId, "markdown")} download={`${sessionId}.md`}>
        Export Markdown
      </a>
      <a className="btn btn-secondary" href={exportUrl(sessionId, "html")} download={`${sessionId}.html`}>
        Export HTML
      </a>
    </div>
  );
}
