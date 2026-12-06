import {readFile, readdir} from "node:fs/promises";
import {DatabaseSync} from "node:sqlite";
import path from "node:path";
import {fileURLToPath} from "node:url";

import {describe, expect, it} from "vitest";

const repositoryRoot = fileURLToPath(new URL("../..", import.meta.url));
const migrationsDirectory = path.join(repositoryRoot, "migrations");
const normalization = "0036_normalize_page_timestamps.sql";

async function migration(filename: string): Promise<string> {
  return readFile(path.join(migrationsDirectory, filename), "utf8");
}

describe("page timestamp normalization migration", () => {
  it("normalizes legacy Page timestamps without touching RFC 3339 rows", async () => {
    const database = new DatabaseSync(":memory:");
    const filenames = (await readdir(migrationsDirectory))
      .filter((filename) => filename.endsWith(".sql"))
      .sort();
    for (const filename of filenames.filter((name) => name < normalization)) {
      database.exec(await migration(filename));
    }

    const insert = database.prepare(
      "INSERT INTO pages " +
        "(id, slug, title, status, published_at, created_at, updated_at) " +
        "VALUES (?, ?, ?, 2, ?, ?, ?)",
    );
    insert.run(
      "legacy-page",
      "contact",
      "Contact",
      "2026-08-14 08:32:21",
      "2026-08-14 08:32:21",
      "2026-08-14 08:32:21",
    );
    insert.run(
      "current-page",
      "about",
      "About",
      null,
      "2026-12-04T11:08:23.595Z",
      "2026-12-04T11:08:23.595Z",
    );

    database.exec(await migration(normalization));
    database.exec(await migration(normalization));

    expect(database.prepare(
      "SELECT id, created_at, published_at, updated_at FROM pages " +
        "WHERE id IN ('legacy-page', 'current-page') ORDER BY id",
    ).all()).toEqual([
      {
        created_at: "2026-12-04T11:08:23.595Z",
        id: "current-page",
        published_at: null,
        updated_at: "2026-12-04T11:08:23.595Z",
      },
      {
        created_at: "2026-08-14T08:32:21.000Z",
        id: "legacy-page",
        published_at: "2026-08-14T08:32:21.000Z",
        updated_at: "2026-08-14T08:32:21.000Z",
      },
    ]);

    // The seeding migrations write the same W3C datetime the Page API and the
    // sitemap publish.
    expect(database.prepare(
      "SELECT updated_at FROM pages WHERE id = 'starter-contact'",
    ).get()).toEqual({
      updated_at: expect.stringMatching(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u,
      ),
    });
    database.close();
  });
});
