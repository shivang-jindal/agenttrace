import { useState } from "react";
import type { FileChangeView } from "@agenttrace/shared";
import { Badge } from "./Badge.tsx";

function lineClass(line: string): string {
  if (line.startsWith("@@")) return "diff-hunk";
  if (line.startsWith("+++") || line.startsWith("---")) return "diff-file";
  if (line.startsWith("+")) return "diff-add";
  if (line.startsWith("-")) return "diff-del";
  return "diff-ctx";
}

export function FileDiff({ file }: { file: FileChangeView }) {
  const [open, setOpen] = useState(true);
  const lines = file.patch ? file.patch.split("\n") : [];

  return (
    <article className="file-diff">
      <header className="file-diff-head">
        <button type="button" className="file-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          <span className="chevron" aria-hidden="true">
            {open ? "▾" : "▸"}
          </span>
          <code>{file.path}</code>
        </button>
        <span className="file-stats">
          <Badge>{file.change}</Badge>
          <span className="stat-add">+{file.additions}</span>
          <span className="stat-del">-{file.deletions}</span>
        </span>
      </header>
      {open ? (
        lines.length > 0 ? (
          <pre className="diff-block" aria-label={`Diff for ${file.path}`}>
            {lines.map((line, index) => (
              <span key={`${index}-${line.slice(0, 8)}`} className={`diff-line ${lineClass(line)}`}>
                {line.length > 0 ? line : " "}
              </span>
            ))}
          </pre>
        ) : (
          <p className="muted file-empty">No diff text was captured for this change.</p>
        )
      ) : null}
    </article>
  );
}
