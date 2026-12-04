import {readFile} from "node:fs/promises";
import path from "node:path";

import Mustache from "mustache";
import {describe, expect, it} from "vitest";

const root = path.resolve(import.meta.dirname, "../..");

function context(options: {
  channelAuthors?: unknown[];
  dateUpdated?: boolean;
  itemAuthors?: unknown[];
}) {
  return {
    authors: options.channelAuthors,
    items: [{
      ...(options.itemAuthors ? {authors: options.itemAuthors} : {}),
      content_html: "<p>Body copy.</p>",
      date_published: "2026-11-02T10:00:00.000Z",
      ...(options.dateUpdated
        ? {date_updated: "2026-11-18T09:30:00.000Z"}
        : {}),
      id: "item",
      image: "https://example.test/cover.avif",
      title: "The Jobs I May Never Create",
      _microfeed: {
        date_published_short: "Mon Nov 02 2026",
        ...(options.dateUpdated
          ? {date_updated_short: "Wed Nov 18 2026"}
          : {}),
        is_first_image: true,
        web_url: "https://example.test/i/item/",
      },
    }],
    title: "Archive",
  };
}

async function render(
  template: "web-feed.mustache" | "web-item.mustache",
  data: Record<string, unknown>,
): Promise<string> {
  const source = await readFile(
    path.join(root, "themes/index", template),
    "utf8",
  );
  return Mustache.render(source, data);
}

describe("index theme presentation", () => {
  it("shows the published date and adds the Updated date when set", async () => {
    const withUpdated = await render(
      "web-item.mustache",
      context({dateUpdated: true}),
    );
    expect(withUpdated).toContain("Published");
    expect(withUpdated).toContain("Mon Nov 02 2026");
    expect(withUpdated).toContain("Updated");
    expect(withUpdated).toContain("Wed Nov 18 2026");

    const withoutUpdated = await render(
      "web-item.mustache",
      context({dateUpdated: false}),
    );
    expect(withoutUpdated).toContain("Published");
    expect(withoutUpdated).not.toContain("Updated");
  });

  it("shows the same dates in feed entries", async () => {
    const html = await render("web-feed.mustache", context({
      dateUpdated: true,
    }));
    expect(html).toContain("Published");
    expect(html).toContain("Mon Nov 02 2026");
    expect(html).toContain("Updated");
    expect(html).toContain("Wed Nov 18 2026");
  });

  it("prints an item author, falling back to the channel author", async () => {
    const own = await render("web-item.mustache", context({
      itemAuthors: [{name: "Item Author", url: "https://example.test/item/"}],
    }));
    expect(own).toContain("Item Author");
    expect(own).toContain('rel="author"');

    const inherited = await render("web-item.mustache", context({
      channelAuthors: [{name: "Primary Author"}],
    }));
    expect(inherited).toContain("Primary Author");
  });

  it("omits the byline when no author exists", async () => {
    const html = await render("web-item.mustache", context({}));
    expect(html).not.toContain("item-byline");
  });

  it("prints every cover and image attachment square", async () => {
    const stylesheet = await readFile(
      path.join(root, "themes/index/web-header.mustache"),
      "utf8",
    );
    expect(stylesheet).toMatch(
      /\.entry-cover\s*\{[^}]*aspect-ratio:\s*1\b/u,
    );
    expect(stylesheet).toMatch(
      /\.item-cover\s*\{[^}]*aspect-ratio:\s*1\b/u,
    );
    expect(stylesheet).toMatch(
      /\.player img\s*\{[^}]*aspect-ratio:\s*1\b/u,
    );
  });
});
