import { getFiles } from "../api.ts";
import { useAsync } from "../hooks/useAsync.ts";
import { FileDiff } from "./FileDiff.tsx";
import { EmptyState, ErrorState, Loading } from "./StateViews.tsx";

export function FilesTab({ sessionId }: { sessionId: string }) {
  const files = useAsync((signal) => getFiles(sessionId, signal), [sessionId]);

  if (files.loading && !files.data) return <Loading label="Loading file changes" />;
  if (files.error) return <ErrorState message={files.error.message} onRetry={files.reload} />;
  if (!files.data) return null;
  if (files.data.items.length === 0) {
    return <EmptyState title="No file changes recorded" body="File edits are captured from Edit/Write tool calls and file-edit events." />;
  }

  return (
    <div className="file-list">
      {files.data.items.map((file) => (
        <FileDiff key={file.id} file={file} />
      ))}
    </div>
  );
}
