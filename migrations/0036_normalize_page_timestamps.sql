-- SQLite's CURRENT_TIMESTAMP writes `YYYY-MM-DD HH:MM:SS`, while application
-- updates write RFC 3339. Migration 0005 normalized items but left Page rows
-- seeded by 0014 and 0021 in the SQLite form, and the sitemap publishes a
-- Page's updated_at as <lastmod>, which must be a W3C datetime. Normalize the
-- remaining legacy Page rows so the sitemap, the Page API, and structured data
-- all read one representation.
UPDATE "pages"
SET
  "created_at" = COALESCE(
    strftime('%Y-%m-%dT%H:%M:%fZ', "created_at"),
    "created_at"
  ),
  "updated_at" = COALESCE(
    strftime('%Y-%m-%dT%H:%M:%fZ', "updated_at"),
    "updated_at"
  ),
  "published_at" = COALESCE(
    strftime('%Y-%m-%dT%H:%M:%fZ', "published_at"),
    "published_at"
  )
WHERE
  instr("created_at", 'T') = 0 OR
  instr("updated_at", 'T') = 0 OR
  ("published_at" IS NOT NULL AND instr("published_at", 'T') = 0);
