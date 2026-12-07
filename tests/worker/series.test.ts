import {env} from "cloudflare:workers";
import {beforeEach, describe, expect, it} from "vitest";

import FeedDb from "@/server/feed/FeedDb";
import {
  assignItemSeries,
  createSeries,
  deleteSeries,
  getSeriesById,
  listSeries,
  SeriesConflictError,
  SeriesRequestError,
  seriesForItems,
  updateSeries,
} from "@/server/series/service";
import {SERIES_KINDS} from "@/shared/Series";
import {STATUSES} from "@/shared/Constants";
import {loadSeriesLandingPage} from "@/server/taxonomy/public";

const ORIGIN = "https://feed.example.com";

async function database(pathname = "/"): Promise<FeedDb> {
  const request = new Request(`${ORIGIN}${pathname}`);
  const db = new FeedDb(env, request);
  await db.getContent();
  return db;
}

async function saveItem(
  db: FeedDb,
  id: string,
  title: string,
  series?: unknown,
  pubDateMs: number = Date.parse("2026-08-01T10:00:00.000Z"),
): Promise<void> {
  await db.putContent({
    item: {
      description: `<p>${title}</p>`,
      id,
      pubDateMs,
      series,
      status: STATUSES.PUBLISHED,
      title,
    },
  });
}

async function setItemsPerPage(db: FeedDb, itemsPerPage: number): Promise<void> {
  const content = await db.getContent();
  await db.putContent({
    settings: {
      webGlobalSettings: {
        ...content.settings.webGlobalSettings,
        itemsPerPage,
      },
    },
  });
}

/** Decodes the HTML entities a theme applies to an attribute value. */
function decodeHtmlAttribute(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, decimal) =>
      String.fromCodePoint(Number(decimal)))
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"');
}

/** Returns the rendered pagination link as a plain URL. */
function paginationHref(
  html: string,
  cursor: "next_cursor" | "prev_cursor",
): string | undefined {
  const match = html.match(new RegExp(`href="([^"]*${cursor}[^"]*)"`));
  return match?.[1] ? decodeHtmlAttribute(match[1]) : undefined;
}

beforeEach(async () => {
  await env.FEED_DB.prepare("DELETE FROM item_series").run();
  await env.FEED_DB.prepare("DELETE FROM series").run();
  await env.FEED_DB.prepare("DELETE FROM items WHERE id LIKE 'ser-%'").run();
});

describe("series service", () => {
  it("creates, lists, updates, and deletes series scoped by kind", async () => {
    const db = await database();
    const created = await createSeries(db.FEED_DB, {
      kind: SERIES_KINDS.POST,
      name: "Building in Public",
    });
    expect(created.name).toBe("Building in Public");
    expect(created.slug).toBe("building-in-public");
    expect(created.kind).toBe(SERIES_KINDS.POST);
    expect(created.id).toBeTruthy();

    const listed = await listSeries(db.FEED_DB);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({
      kind: SERIES_KINDS.POST,
      name: "Building in Public",
      slug: "building-in-public",
    });

    const updated = await updateSeries(db.FEED_DB, created.id, {
      description: "A series about shipping.",
      name: "Building in Public 2",
    });
    expect(updated.name).toBe("Building in Public 2");
    expect(updated.slug).toBe("building-in-public");
    expect(updated.description).toBe("A series about shipping.");

    await deleteSeries(db.FEED_DB, created.id);
    expect(await listSeries(db.FEED_DB)).toHaveLength(0);
    expect(await getSeriesById(db.FEED_DB, created.id)).toBeNull();
  });

  it("filters series by kind", async () => {
    const db = await database();
    await createSeries(db.FEED_DB, {kind: SERIES_KINDS.POST, name: "Essays"});
    await createSeries(db.FEED_DB, {
      kind: SERIES_KINDS.PODCAST,
      name: "Podcast Series",
    });

    const posts = await listSeries(db.FEED_DB, SERIES_KINDS.POST);
    expect(posts.map((entry) => entry.name)).toEqual(["Essays"]);
    const podcasts = await listSeries(db.FEED_DB, SERIES_KINDS.PODCAST);
    expect(podcasts.map((entry) => entry.name)).toEqual(["Podcast Series"]);
  });

  it("rejects duplicate names and slugs within a kind", async () => {
    const db = await database();
    await createSeries(db.FEED_DB, {kind: SERIES_KINDS.POST, name: "Essays"});
    await expect(createSeries(db.FEED_DB, {
      kind: SERIES_KINDS.POST,
      name: "essays",
    })).rejects.toBeInstanceOf(SeriesConflictError);
    await expect(createSeries(db.FEED_DB, {
      kind: SERIES_KINDS.POST,
      name: "Notes",
      slug: "essays",
    })).rejects.toBeInstanceOf(SeriesConflictError);
  });

  it("allows the same name and slug across different kinds", async () => {
    const db = await database();
    const post = await createSeries(db.FEED_DB, {
      kind: SERIES_KINDS.POST,
      name: "Season One",
    });
    const podcast = await createSeries(db.FEED_DB, {
      kind: SERIES_KINDS.PODCAST,
      name: "Season One",
    });
    expect(post.slug).toBe("season-one");
    expect(podcast.slug).toBe("season-one");
    expect(post.id).not.toBe(podcast.id);
  });

  it("rejects empty names and invalid kinds", async () => {
    const db = await database();
    await expect(createSeries(db.FEED_DB, {kind: SERIES_KINDS.POST, name: "  "}))
      .rejects.toBeInstanceOf(SeriesRequestError);
    await expect(createSeries(db.FEED_DB, {
      kind: "video" as never,
      name: "Bad",
    })).rejects.toBeInstanceOf(SeriesRequestError);
  });

  it("assigns an item to a series with a number and clears it", async () => {
    const db = await database();
    const series = await createSeries(db.FEED_DB, {
      kind: SERIES_KINDS.POST,
      name: "Essays",
    });

    await assignItemSeries(db.FEED_DB, "ser-item-1", {
      id: series.id,
      series_number: 3,
    });
    const byItem = await seriesForItems(db.FEED_DB, ["ser-item-1"]);
    expect(byItem.get("ser-item-1")).toMatchObject({
      series: {id: series.id, name: "Essays"},
      series_number: 3,
    });

    await assignItemSeries(db.FEED_DB, "ser-item-1", null);
    expect(await seriesForItems(db.FEED_DB, ["ser-item-1"]))
      .not.toHaveProperty("ser-item-1");
  });

  it("ignores invalid series numbers", async () => {
    const db = await database();
    const series = await createSeries(db.FEED_DB, {
      kind: SERIES_KINDS.POST,
      name: "Essays",
    });
    await assignItemSeries(db.FEED_DB, "ser-item-2", {
      id: series.id,
      series_number: -5,
    });
    const byItem = await seriesForItems(db.FEED_DB, ["ser-item-2"]);
    expect(byItem.get("ser-item-2")?.series_number).toBeNull();
  });
});

describe("item series persistence", () => {
  it("round-trips series through putContent and getContent", async () => {
    const db = await database();
    const series = await createSeries(db.FEED_DB, {
      kind: SERIES_KINDS.POST,
      name: "Essays",
    });

    await saveItem(db, "ser-item-3", "Hello", {
      id: series.id,
      series_number: 2,
    });
    const content = await db.getContent({
      limit: 10,
      queryKwargs: {id: "ser-item-3"},
      searchParams: new URLSearchParams(),
    });
    const item = content.items?.[0];
    expect(item).toBeTruthy();
    expect(item.series).toMatchObject({
      id: series.id,
      kind: SERIES_KINDS.POST,
      name: "Essays",
      slug: "essays",
      series_number: 2,
    });
  });

  it("clears the series assignment when saving an item without one", async () => {
    const db = await database();
    const series = await createSeries(db.FEED_DB, {
      kind: SERIES_KINDS.POST,
      name: "Essays",
    });
    await saveItem(db, "ser-item-4", "First", {id: series.id});
    await saveItem(db, "ser-item-4", "Second", null);
    const content = await db.getContent({
      limit: 10,
      queryKwargs: {id: "ser-item-4"},
      searchParams: new URLSearchParams(),
    });
    expect(content.items?.[0]?.series).toBeNull();
  });

  it("exposes series in the public JSON feed", async () => {
    const db = await database();
    const series = await createSeries(db.FEED_DB, {
      kind: SERIES_KINDS.POST,
      description: "A series about writing.",
      name: "Essays",
    });
    await saveItem(db, "ser-item-5", "Public post", {
      id: series.id,
      series_number: 4,
    });

    const publicFeed = await db.getPublicJsonData(
      await db.getContent({
        limit: 10,
        queryKwargs: {id: "ser-item-5"},
        searchParams: new URLSearchParams(),
      }),
      true,
    );
    const item = publicFeed.items?.[0];
    expect(item.series).toEqual({
      id: series.id,
      kind: SERIES_KINDS.POST,
      name: "Essays",
      slug: "essays",
      url: "https://feed.example.com/series/post/essays/",
      description: "A series about writing.",
      series_number: 4,
    });
  });

  it("builds a series landing page with only its items", async () => {
    const db = await database();
    const content = await db.getContent();
    await db.putContent({
      channel: {...content.channel, title: "Kiran Brahma"},
    });
    const series = await createSeries(db.FEED_DB, {
      description: "A series about writing.",
      kind: SERIES_KINDS.POST,
      name: "Essays",
    });
    await saveItem(db, "ser-item-6", "In series", {id: series.id});
    await saveItem(db, "ser-item-7", "Not in series");

    const result = await loadSeriesLandingPage(
      env,
      new Request(`${ORIGIN}/series/post/essays/`),
      SERIES_KINDS.POST,
      "essays",
    );

    expect(result.kind).toBe("page");
    if (result.kind !== "page") return;
    expect(result.layout.title).toBe("Essays");
    expect(result.layout.canonicalUrl).toBe(
      "https://feed.example.com/series/post/essays/",
    );
    expect(result.layout.bodyHtml).toContain("In series");
    expect(result.layout.bodyHtml).not.toContain("Not in series");
    // The listing heading carries the series name, but the site chrome keeps
    // the website name instead of renaming the site to the series.
    expect(result.layout.bodyHtml).toContain(">Essays<");
    expect(result.layout.bodyStart).toContain('aria-label="Kiran Brahma home"');
    expect(result.layout.bodyStart).not.toContain(">Essays<");
  });

  it("returns not-found for an unknown series slug", async () => {
    const db = await database();
    await createSeries(db.FEED_DB, {
      kind: SERIES_KINDS.POST,
      name: "Essays",
    });

    const result = await loadSeriesLandingPage(
      env,
      new Request(`${ORIGIN}/series/post/missing/`),
      SERIES_KINDS.POST,
      "missing",
    );
    expect(result.kind).toBe("not-found");
  });

  it("paginates a series landing page over the series' own items", async () => {
    const db = await database();
    await setItemsPerPage(db, 2);
    const series = await createSeries(db.FEED_DB, {
      kind: SERIES_KINDS.POST,
      name: "Build Log",
    });

    await saveItem(
      db,
      "ser-page-1",
      "Part one",
      {id: series.id},
      Date.parse("2026-08-01T10:00:00.000Z"),
    );
    await saveItem(
      db,
      "ser-page-2",
      "Part two",
      {id: series.id},
      Date.parse("2026-08-02T10:00:00.000Z"),
    );
    await saveItem(
      db,
      "ser-page-3",
      "Part three",
      {id: series.id},
      Date.parse("2026-08-03T10:00:00.000Z"),
    );
    // Newer unrelated posts must not fill the series page or its cursor.
    for (let index = 1; index <= 4; index += 1) {
      await saveItem(
        db,
        `ser-page-unrelated-${index}`,
        `Unrelated post ${index}`,
        undefined,
        Date.parse(`2026-09-0${index}T10:00:00.000Z`),
      );
    }

    const first = await loadSeriesLandingPage(
      env,
      new Request(`${ORIGIN}/series/post/build-log/`),
      SERIES_KINDS.POST,
      "build-log",
    );
    expect(first.kind).toBe("page");
    if (first.kind !== "page") return;
    expect(first.layout.title).toBe("Build Log");
    expect(first.layout.bodyHtml).toContain("Part three");
    expect(first.layout.bodyHtml).toContain("Part two");
    expect(first.layout.bodyHtml).not.toContain("Part one");
    expect(first.layout.bodyHtml).not.toContain("Unrelated post");

    const nextHref = paginationHref(first.layout.bodyHtml, "next_cursor");
    expect(nextHref).toBeTruthy();
    expect(paginationHref(first.layout.bodyHtml, "prev_cursor")).toBeUndefined();
    const nextUrl = new URL(nextHref!);
    expect(nextUrl.pathname).toBe("/series/post/build-log/");

    const second = await loadSeriesLandingPage(
      env,
      new Request(nextHref!),
      SERIES_KINDS.POST,
      "build-log",
    );
    expect(second.kind).toBe("page");
    if (second.kind !== "page") return;
    expect(second.layout.title).toBe("Build Log");
    expect(second.layout.bodyHtml).toContain("Part one");
    expect(second.layout.bodyHtml).not.toContain("Part three");
    expect(second.layout.bodyHtml).not.toContain("Unrelated post");

    const prevHref = paginationHref(second.layout.bodyHtml, "prev_cursor");
    expect(prevHref).toBeTruthy();
    expect(new URL(prevHref!).pathname).toBe("/series/post/build-log/");
  });
});
