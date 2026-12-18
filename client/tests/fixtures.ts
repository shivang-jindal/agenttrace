import { createEvent } from "@agenttrace/shared";
import type {
  Aggregates,
  EventView,
  FileChangeView,
  SessionSummary,
  SpanView,
  StatsView,
  TokenTotals,
  ToolStat,
} from "@agenttrace/shared";

export const tokens: TokenTotals = {
  input: 1000,
  output: 500,
  cacheRead: 200,
  cacheWrite: 0,
  reasoning: 100,
  total: 1700,
};

export const toolStat: ToolStat = {
  name: "Edit",
  calls: 1,
  errors: 0,
  totalMs: 1200,
  avgMs: 1200,
  maxMs: 1200,
};

export const session: SessionSummary = {
  id: "ses_1",
  title: "Demo session",
  source: "opencode",
  model: "claude-sonnet-4-5",
  cwd: "/repo/demo",
  status: "completed",
  startedAt: "2026-01-02T03:00:00.000Z",
  endedAt: "2026-01-02T03:00:06.000Z",
  updatedAt: "2026-01-02T03:00:06.000Z",
  eventCount: 7,
  tokens,
  costUsd: 0.5,
  redactionCount: 2,
  fileCount: 1,
  toolCallCount: 1,
};

export const secondSession: SessionSummary = {
  ...session,
  id: "ses_2",
  title: "Second session",
  source: "claude-code",
  status: "active",
  costUsd: 1.25,
};

export const aggregates: Aggregates = {
  sessionId: "ses_1",
  tokens,
  costUsd: 0.5,
  eventCounts: { prompt: 1, "tool.call": 1, "tool.result": 1 },
  tools: [toolStat],
  files: { changes: 1, files: 1, additions: 1, deletions: 1 },
  redactions: [{ rule: "email", label: "Email address", count: 2 }],
  durationMs: 6000,
  firstEventAt: "2026-01-02T03:00:00.000Z",
  lastEventAt: "2026-01-02T03:00:06.000Z",
};

export const toolCallEvent: EventView = {
  ...createEvent({
    id: "evt_1",
    sessionId: "ses_1",
    seq: 2,
    ts: "2026-01-02T03:00:02.000Z",
    type: "tool.call",
    data: { toolCallId: "call_1", name: "Edit", input: { file_path: "src/a.ts" } },
  }),
  redactionCount: 0,
};

export const promptEvent: EventView = {
  ...createEvent({
    id: "evt_2",
    sessionId: "ses_1",
    seq: 1,
    ts: "2026-01-02T03:00:01.000Z",
    type: "prompt",
    data: { text: "hello world", role: "user" },
  }),
  redactionCount: 2,
};

export const span: SpanView = {
  id: "spn_1",
  sessionId: "ses_1",
  toolCallId: "call_1",
  name: "Edit",
  status: "ok",
  startedAt: "2026-01-02T03:00:02.000Z",
  endedAt: "2026-01-02T03:00:03.200Z",
  durationMs: 1200,
  input: null,
  output: "edited",
  error: null,
};

export const errorSpan: SpanView = {
  ...span,
  id: "spn_2",
  toolCallId: "call_2",
  name: "Bash",
  status: "error",
  startedAt: "2026-01-02T03:00:04.000Z",
  endedAt: "2026-01-02T03:00:04.500Z",
  durationMs: 500,
  output: "exit 1",
  error: "exit 1",
};

export const file: FileChangeView = {
  id: "fil_1",
  sessionId: "ses_1",
  eventId: "evt_3",
  path: "src/a.ts",
  change: "modify",
  additions: 1,
  deletions: 1,
  patch: "@@ -1,2 +1,2 @@\n-old line\n+new line\n context",
  ts: "2026-01-02T03:00:03.000Z",
};

export const stats: StatsView = {
  sessions: 2,
  events: 9,
  tokens: 3400,
  costUsd: 1.75,
  sources: [
    { source: "opencode", sessions: 1 },
    { source: "claude-code", sessions: 1 },
  ],
  tools: [
    { name: "Edit", calls: 3 },
    { name: "Bash", calls: 1 },
  ],
};
