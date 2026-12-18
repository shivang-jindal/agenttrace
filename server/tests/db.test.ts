import { afterEach, describe, expect, it } from "vitest";
import { all, get, openDatabase, run } from "../src/db.ts";
import type { Db } from "../src/db.ts";

describe("statement cache", () => {
  const dbs: Db[] = [];
  afterEach(() => {
    for (const db of dbs.splice(0)) db.close();
  });

  it("binds parameters per call and never shares statements across databases", () => {
    const a = openDatabase(":memory:");
    const b = openDatabase(":memory:");
    dbs.push(a, b);
    for (const db of [a, b]) run(db, "CREATE TABLE items (id TEXT, n INTEGER)");
    run(a, "INSERT INTO items VALUES (?, ?)", "a1", 1);
    run(b, "INSERT INTO items VALUES (?, ?)", "b1", 2);

    for (let i = 0; i < 3; i += 1) {
      expect(get(a, "SELECT id FROM items WHERE n = ?", 1)?.id).toBe("a1");
      expect(get(b, "SELECT id FROM items WHERE n = ?", 2)?.id).toBe("b1");
      expect(all(a, "SELECT id FROM items")).toHaveLength(1);
      expect(all(b, "SELECT id FROM items")).toHaveLength(1);
    }
  });
});
