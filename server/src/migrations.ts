export interface Migration {
  version: number;
  name: string;
  up: string;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: "core sessions events spans",
    up: `
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  source TEXT NOT NULL,
  model TEXT,
  cwd TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  started_at TEXT NOT NULL,
  ended_at TEXT,
  updated_at TEXT NOT NULL,
  event_count INTEGER NOT NULL DEFAULT 0,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens INTEGER NOT NULL DEFAULT 0,
  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  reasoning_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd REAL NOT NULL DEFAULT 0,
  redaction_count INTEGER NOT NULL DEFAULT 0,
  file_count INTEGER NOT NULL DEFAULT 0,
  tool_call_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE events (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  ts TEXT NOT NULL,
  type TEXT NOT NULL,
  actor TEXT NOT NULL,
  data_json TEXT NOT NULL,
  meta_json TEXT,
  redaction_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE (session_id, seq)
);

CREATE INDEX idx_events_session ON events (session_id, seq);
CREATE INDEX idx_sessions_started ON sessions (started_at DESC);

CREATE TABLE spans (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  tool_call_id TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  duration_ms INTEGER,
  input_json TEXT,
  output TEXT,
  error TEXT,
  UNIQUE (session_id, tool_call_id)
);
`,
  },
  {
    version: 2,
    name: "file changes and search indexes",
    up: `
CREATE TABLE file_changes (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  change TEXT NOT NULL,
  additions INTEGER NOT NULL DEFAULT 0,
  deletions INTEGER NOT NULL DEFAULT 0,
  patch TEXT,
  ts TEXT NOT NULL
);

CREATE INDEX idx_file_changes_session ON file_changes (session_id, path);
CREATE INDEX idx_file_changes_ts ON file_changes (ts DESC);
CREATE INDEX idx_events_type ON events (type);
CREATE INDEX idx_events_ts ON events (ts DESC);
CREATE INDEX idx_spans_session ON spans (session_id, name);
CREATE INDEX idx_sessions_source ON sessions (source);
CREATE INDEX idx_sessions_status ON sessions (status);
`,
  },
  {
    version: 3,
    name: "per-rule redaction details",
    up: `
ALTER TABLE events ADD COLUMN redaction_json TEXT;
`,
  },
];
