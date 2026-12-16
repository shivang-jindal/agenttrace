export type Tone = "neutral" | "success" | "danger" | "warning" | "info";

export function statusTone(status: string): Tone {
  switch (status) {
    case "completed":
    case "ok":
      return "success";
    case "error":
      return "danger";
    case "active":
    case "running":
      return "info";
    default:
      return "neutral";
  }
}

export function sourceTone(source: string): Tone {
  switch (source) {
    case "claude-code":
      return "warning";
    case "opencode":
      return "info";
    case "hook":
      return "success";
    default:
      return "neutral";
  }
}
