import {afterEach, describe, expect, it, vi} from "vitest";

import FeedPublicJsonBuilder from "@/server/feed/FeedPublicJsonBuilder";
import FeedPublicRssBuilder from "@/server/feed/FeedPublicRssBuilder";
import {LEGACY_DEFAULT_FAVICON_URL} from "@/shared/Favicon";
import {STATUSES} from "@/shared/Constants";

function buildChannel(faviconUrl: string) {
  const builder = new FeedPublicJsonBuilder(
    {
      channel: {
        image: "channel/image.png",
        title: "Example feed",
      },
      settings: {
        webGlobalSettings: {
          favicon: {
            contentType: "image/png",
            url: faviconUrl,
          },
          publicBucketUrl: "/media/",
        },
      },
    },
    "https://feed.example.com",
    new Request("https://feed.example.com/json/"),
  );

  return builder._buildPublicContentChannel();
}

describe("public JSON feed favicon", () => {
  it("falls back to the channel image before a favicon is uploaded", () => {
    expect(buildChannel(LEGACY_DEFAULT_FAVICON_URL)).toMatchObject({
      favicon: "/media/channel/image.png",
      icon: "/media/channel/image.png",
    });
  });

  it("uses a separately uploaded favicon", () => {
    expect(buildChannel("uploads/favicon.png")).toMatchObject({
      favicon: "/media/uploads/favicon.png",
      icon: "/media/channel/image.png",
    });
  });
});

describe("public JSON item plain text", () => {
  it("uses only normalized stored text without a runtime HTML fallback", () => {
    const json = new FeedPublicJsonBuilder(
      {
        channel: {title: "Example feed"},
        items: [{
          contentText: "Stored text",
          description: "<p>HTML text</p>",
          id: "stored-item",
          pubDateMs: Date.parse("2026-08-01T00:00:00.000Z"),
          status: STATUSES.PUBLISHED,
          title: "Stored item",
        }, {
          description: "<p>Must not be stripped while rendering</p>",
          id: "unmigrated-item",
          pubDateMs: Date.parse("2026-08-01T00:00:00.000Z"),
          status: STATUSES.PUBLISHED,
          title: "Unmigrated item",
        }],
        settings: {},
      },
      "https://feed.example.com",
      new Request("https://feed.example.com/json/"),
    ).getJsonData() as any;
    expect(json.items[0].content_text).toBe("Stored text");
    expect(json.items[1].content_text).toBe("");
  });
});

describe("public JSON item ordering", () => {
  it("marks the first visible item that carries an image", () => {
    const json = new FeedPublicJsonBuilder(
      {
        channel: {title: "Example feed"},
        items: [{
          id: "unpublished-first",
          image: "hidden.jpg",
          pubDateMs: Date.parse("2026-08-01T00:00:00.000Z"),
          status: STATUSES.UNPUBLISHED,
          title: "Hidden item",
        }, {
          id: "text-only",
          pubDateMs: Date.parse("2026-08-02T00:00:00.000Z"),
          status: STATUSES.PUBLISHED,
          title: "Text only",
        }, {
          id: "first-image",
          image: "a.jpg",
          pubDateMs: Date.parse("2026-08-03T00:00:00.000Z"),
          status: STATUSES.PUBLISHED,
          title: "First image",
        }, {
          id: "second-image",
          image: "b.jpg",
          pubDateMs: Date.parse("2026-08-04T00:00:00.000Z"),
          status: STATUSES.PUBLISHED,
          title: "Second image",
        }],
        settings: {},
      },
      "https://feed.example.com",
      new Request("https://feed.example.com/json/"),
    ).getJsonData() as any;

    expect(json.items.map((item: any) => item.id)).toEqual([
      "text-only",
      "first-image",
      "second-image",
    ]);
    // An image-less first item must not take the priority away from a later one.
    expect(json.items[0]._microfeed).not.toHaveProperty("is_first_image");
    expect(json.items[1]._microfeed.is_first_image).toBe(true);
    // Every other item omits the key so a theme never prioritises two images.
    expect(json.items[2]._microfeed).not.toHaveProperty("is_first_image");
  });
});

describe("public JSON item Updated date", () => {
  function buildItems(items: any[]) {
    return new FeedPublicJsonBuilder(
      {
        channel: {title: "Example feed"},
        items,
        settings: {},
      },
      "https://feed.example.com",
      new Request("https://feed.example.com/json/"),
    ).getJsonData() as any;
  }

  it("exposes an author-set Updated date with a readable label", () => {
    const updatedAt = Date.parse("2026-09-02T15:30:00.000Z");
    const json = buildItems([{
      dateUpdatedMs: updatedAt,
      id: "revised",
      pubDateMs: Date.parse("2026-08-13T10:00:00.000Z"),
      status: STATUSES.PUBLISHED,
      title: "Revised essay",
    }]);

    expect(json.items[0].date_updated).toBe("2026-09-02T15:30:00.000Z");
    expect(json.items[0]._microfeed.date_updated_ms).toBe(updatedAt);
    expect(json.items[0]._microfeed.date_updated_short)
      .toBe("Wed Sep 02 2026");
  });

  it("omits the Updated date so themes show only the published date", () => {
    const json = buildItems([{
      id: "original",
      pubDateMs: Date.parse("2026-08-13T10:00:00.000Z"),
      status: STATUSES.PUBLISHED,
      title: "Original essay",
    }]);

    expect(json.items[0]).not.toHaveProperty("date_updated");
    expect(json.items[0]._microfeed).not.toHaveProperty("date_updated_ms");
    expect(json.items[0]._microfeed).not.toHaveProperty("date_updated_short");
  });
});

describe("public JSON item authors", () => {
  function buildFeed(channel: any, item: any) {
    return new FeedPublicJsonBuilder(
      {
        channel: {title: "Example feed", ...channel},
        items: [{
          id: "item",
          pubDateMs: Date.parse("2026-08-13T10:00:00.000Z"),
          status: STATUSES.PUBLISHED,
          title: "Item",
          ...item,
        }],
        settings: {},
      },
      "https://feed.example.com",
      new Request("https://feed.example.com/json/"),
    ).getJsonData() as any;
  }

  it("prefers an item's own authors over the channel authors", () => {
    const json = buildFeed(
      {authorIdentities: [{name: "Channel Author"}]},
      {authorIdentities: [{name: "Item Author", url: "https://example.test/item/"}]},
    );
    expect(json.items[0].authors).toEqual([
      {name: "Item Author", url: "https://example.test/item/"},
    ]);
  });

  it("inherits the channel authors when the item has none", () => {
    const json = buildFeed(
      {authorIdentities: [{name: "Channel Author"}]},
      {},
    );
    expect(json.items[0].authors).toEqual([{name: "Channel Author"}]);
  });

  it("falls back to the channel publisher as the primary author", () => {
    const json = buildFeed({publisher: "Primary Author"}, {});
    expect(json.items[0].authors).toEqual([{name: "Primary Author"}]);
    expect(json._microfeed.authors).toEqual([{name: "Primary Author"}]);
  });

  it("omits authors when neither the item nor the channel sets one", () => {
    const json = buildFeed({}, {});
    expect(json.items[0]).not.toHaveProperty("authors");
    expect(json._microfeed).not.toHaveProperty("authors");
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("public channel copyright", () => {
  it("resolves current_year in JSON and RSS output", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-01T00:00:00.000Z"));

    const json = new FeedPublicJsonBuilder(
      {
        channel: {
          copyright: "© {{ current_year }} Example Publisher",
          title: "Example feed",
        },
        items: [],
        settings: {},
      },
      "https://feed.example.com",
      new Request("https://feed.example.com/json/"),
    ).getJsonData() as any;

    expect(json._microfeed.copyright).toBe("© 2027 Example Publisher");
    const rss = new FeedPublicRssBuilder(
      json,
      "https://feed.example.com",
    ).getRssData();
    expect(rss).toContain(
      "<copyright>© 2027 Example Publisher</copyright>",
    );

    const directRss = new FeedPublicRssBuilder({
      _microfeed: {copyright: "©{{ current_year }}"},
      items: [],
      title: "Example feed",
    }, "https://feed.example.com").getRssData();
    expect(directRss).toContain("<copyright>©2027</copyright>");
  });

  it("keeps static and unsupported copyright expressions unchanged", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-01T00:00:00.000Z"));

    const copyright = "© 2024 / {{unknown}} / {{_microfeed.base_url}}";
    const json = new FeedPublicJsonBuilder(
      {
        channel: {copyright, title: "Example feed"},
        items: [],
        settings: {},
      },
      "https://feed.example.com",
      new Request("https://feed.example.com/json/"),
    ).getJsonData() as any;

    expect(json._microfeed.copyright).toBe(copyright);
  });
});
