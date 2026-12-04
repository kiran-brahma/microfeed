import {readFile} from "node:fs/promises";
import path from "node:path";

import Mustache from "mustache";
import {describe, expect, it} from "vitest";

const root = path.resolve(import.meta.dirname, "../..");

function itemContext(itemAuthors?: unknown[], channelAuthors?: unknown[]) {
  return {
    authors: channelAuthors,
    items: [{
      ...(itemAuthors ? {authors: itemAuthors} : {}),
      content_html: "<p>Body copy.</p>",
      date_published: "2026-08-13T10:00:00.000Z",
      date_updated: "2026-09-02T15:30:00.000Z",
      id: "item",
      title: "Item title",
      _microfeed: {
        date_published_short: "Thu Aug 13 2026",
        date_updated_short: "Wed Sep 02 2026",
        web_url: "https://example.test/i/item/",
      },
    }],
  };
}

async function render(context: Record<string, unknown>): Promise<string> {
  const template = await readFile(
    path.join(root, "themes/personal/web-item.mustache"),
    "utf8",
  );
  return Mustache.render(template, context);
}

describe("personal theme author byline", () => {
  it("shows an item's own author as a linked byline", async () => {
    const html = await render(itemContext([
      {name: "Item Author", url: "https://example.test/item-author/"},
    ]));

    expect(html).toContain('class="mf-item-byline"');
    expect(html).toContain('rel="author"');
    expect(html).toContain("Item Author");
  });

  it("falls back to the channel author when the item has none", async () => {
    const html = await render(itemContext(undefined, [
      {name: "Primary Author"},
    ]));

    expect(html).toContain('class="mf-item-byline"');
    expect(html).toContain("Primary Author");
  });

  it("omits the byline when no author exists", async () => {
    const html = await render(itemContext());

    expect(html).not.toContain("mf-item-byline");
    expect(html).toContain("mf-item-title");
  });
});
