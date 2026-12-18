import { afterEach, describe, expect, it } from "vitest";
import { MIGRATIONS } from "../src/migrations.ts";
import { migrate, openDatabase, schemaVersion } from "../src/db.ts";

describe("migrations", () => {
  const dbs: ReturnType<typeof openDatabase>[] = [];
  afterEach(() => {
    for (const db of dbs.splice(0)) db.close();
  });

  it("applies every migration once", () => {
    const db = openDatabase(":memory:");
    dbs.push(db);
    expect(schemaVersion(db)).toBe(MIGRATIONS.length);
    const rows = db.prepare("SELECT version, name FROM schema_migrations ORDER BY version").all();
    expect(rows.map((row) => Number(row.version))).toEqual(MIGRATIONS.map((migration) => migration.version));

    migrate(db);
    const count = db.prepare("SELECT COUNT(*) AS n FROM schema_migrations").get();
    expect(Number(count?.n)).toBe(MIGRATIONS.length);
  });

  it("creates the core tables and enforces cascades", () => {
    const db = openDatabase(":memory:");
    dbs.push(db);
    for (const table of ["sessions", "events", "spans", "file_changes"]) {
      const row = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
      expect(row?.name).toBe(table);
    }
    const columns = db.prepare("PRAGMA table_info(events)").all().map((row) => String(row.name));
    expect(columns).toContain("redaction_json");

    db.exec(`
      INSERT INTO sessions (id, title, source, started_at, updated_at) VALUES ('s1', 'T', 'generic', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
      INSERT INTO events (id, session_id, seq, ts, type, actor, data_json, created_at) VALUES ('e1', 's1', 1, '2026-01-01T00:00:00Z', 'prompt', 'user', '{}', '2026-01-01T00:00:00Z');
    `);
    db.exec("DELETE FROM sessions WHERE id = 's1'");
    expect(db.prepare("SELECT COUNT(*) AS n FROM events").get()).toMatchObject({ n: 0 });
  });
});
