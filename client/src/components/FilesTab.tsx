import { useState } from "react";
import { getFiles } from "../api.ts";
import { useAsync } from "../hooks/useAsync.ts";
import { FileDiff } from "./FileDiff.tsx";
import { EmptyState, ErrorState, Loading } from "./StateViews.tsx";

export function FilesTab({ sessionId }: { sessionId: string }) {
  const files = useAsync((signal) => getFiles(sessionId, signal), [sessionId]);
  const [query, setQuery] = useState("");

  if (files.loading && !files.data) return <Loading label="Loading file changes" />;
  if (files.error) return <ErrorState message={files.error.message} onRetry={files.reload} />;
  if (!files.data) return null;
  if (files.data.items.length === 0) {
    return <EmptyState title="No file changes recorded" body="File edits are captured from Edit/Write tool calls and file-edit events." />;
  }

  const term = query.trim().toLowerCase();
  const filtered = term ? files.data.items.filter((file) => file.path.toLowerCase().includes(term)) : files.data.items;

  return (
    <div className="file-list">
      <div className="files-toolbar">
        <label className="field field-inline field-grow">
          <span className="field-label">Filter files</span>
          <input
            type="search"
            value={query}
            placeholder="src/components…"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <span className="muted files-count">
          {filtered.length} of {files.data.items.length} changes
        </span>
      </div>
      {filtered.length === 0 ? (
        <EmptyState title="No files match" body="Clear the filter to see every change." />
      ) : (
        filtered.map((file) => <FileDiff key={file.id} file={file} />)
      )}
    </div>
  );
}
