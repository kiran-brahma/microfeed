import {CODE_TYPES} from "@/shared/Constants";
import {PUBLIC_URLS} from "@/shared/StringUtils";
import type {SeriesKind} from "@/shared/Series";
import {loadPublishedFeed, shouldHidePublicWeb, type LoadedFeed} from "@/server/feed/feed";
import Theme from "@/server/themes/Theme";
import {themeAssetBaseUrl} from "@/server/themes/ThemeAssets";
import {navigationPages} from "@/server/pages/service";
import {getCategoryBySlug} from "@/server/categories/service";
import {getSeriesBySlug} from "@/server/series/service";
import {enrichThemeFeedWithImageAltText} from "@/server/themes/ThemeImageAltText";
import type {PublicFeed} from "@/types";

interface TaxonomyLandingLayout {
  bodyEnd: string;
  bodyHtml: string;
  bodyStart: string;
  canonicalUrl: string;
  channelImage: string;
  description: string;
  favicon?: {contentType?: string; url?: string};
  headHtml: string;
  language?: string;
  publicBucketUrl?: string;
  searchEnabled: boolean;
  sharedBodyEnd: string;
  sharedBodyStart: string;
  sharedHeadHtml: string;
  title: string;
}

export type TaxonomyLandingResult =
  | {kind: "not-found"}
  | {kind: "page"; layout: TaxonomyLandingLayout; status: 200};

interface LandingOptions {
  canonicalUrl: string;
  description: string;
  title: string;
}

/**
 * Renders a category or series landing page by reusing the theme's feed
 * template with the taxonomy's item page. The heading becomes the taxonomy
 * name and the list shows only the matching published items, paginated with
 * the same cursor links as the home page.
 */
async function buildLandingLayout(
  runtimeEnv: Env,
  request: Request,
  loaded: LoadedFeed & {publicFeed: PublicFeed},
  options: LandingOptions,
): Promise<TaxonomyLandingLayout> {
  const navigation = await navigationPages(loaded.database.FEED_DB, request);
  const assetBaseUrl = themeAssetBaseUrl(
    runtimeEnv,
    request.url,
    loaded.content.activeTheme?.assetOwnerThemeId,
    loaded.content.activeTheme?.bundle.assets,
  );
  const extraContext = {navigation_pages: navigation};
  const landingFeed = await enrichThemeFeedWithImageAltText(
    loaded.database.FEED_DB,
    {
      ...loaded.publicFeed,
      title: options.title,
      description: options.description || undefined,
    },
  );
  // The taxonomy name belongs to the feed listing only. Site chrome such as
  // the header wordmark and footer renders from the untouched site feed, so a
  // series or category name can never replace the website name there.
  const chromeFeed = loaded.publicFeed;
  const landingTheme = new Theme(
    landingFeed,
    loaded.content.settings,
    null,
    loaded.content.activeTheme,
    assetBaseUrl,
    extraContext,
  );
  const chromeTheme = new Theme(
    chromeFeed,
    loaded.content.settings,
    null,
    loaded.content.activeTheme,
    assetBaseUrl,
    extraContext,
  );
  const chromeSharedTheme = new Theme(
    chromeFeed,
    loaded.content.settings,
    CODE_TYPES.SHARED,
    loaded.content.activeTheme,
    assetBaseUrl,
    extraContext,
  );
  const webSettings = loaded.content.settings?.webGlobalSettings ?? {};
  return {
    bodyEnd: chromeTheme.getWebBodyEnd().html,
    bodyHtml: landingTheme.getWebFeed().html,
    bodyStart: chromeTheme.getWebBodyStart().html,
    canonicalUrl: options.canonicalUrl,
    channelImage: String(loaded.content.channel?.image ?? ""),
    description: options.description,
    favicon: webSettings.favicon,
    headHtml: landingTheme.getWebHeader().html,
    language: loaded.publicFeed.language,
    publicBucketUrl: webSettings.publicBucketUrl,
    searchEnabled: landingTheme.supportsPagesAndSearch(),
    sharedBodyEnd: chromeSharedTheme.getWebBodyEnd().html,
    sharedBodyStart: chromeSharedTheme.getWebBodyStart().html,
    sharedHeadHtml: chromeSharedTheme.getWebHeader().html,
    title: options.title,
  };
}

export async function loadCategoryLandingPage(
  runtimeEnv: Env,
  request: Request,
  slug: string,
): Promise<TaxonomyLandingResult> {
  const category = await getCategoryBySlug(runtimeEnv.FEED_DB, slug);
  if (!category) return {kind: "not-found"};
  const loaded = await loadPublishedFeed(runtimeEnv, request, {
    includeActiveTheme: true,
    taxonomy: {id: category.id, kind: "category"},
  });
  if (shouldHidePublicWeb(loaded.content)) return {kind: "not-found"};
  const canonicalUrl = PUBLIC_URLS.webCategory(
    category.slug,
    new URL(request.url).origin,
  );
  return {
    kind: "page",
    layout: await buildLandingLayout(runtimeEnv, request, loaded, {
      canonicalUrl,
      description: category.name,
      title: category.name,
    }),
    status: 200,
  };
}

export async function loadSeriesLandingPage(
  runtimeEnv: Env,
  request: Request,
  kind: SeriesKind,
  slug: string,
): Promise<TaxonomyLandingResult> {
  const series = await getSeriesBySlug(runtimeEnv.FEED_DB, kind, slug);
  if (!series) return {kind: "not-found"};
  const loaded = await loadPublishedFeed(runtimeEnv, request, {
    includeActiveTheme: true,
    taxonomy: {id: series.id, kind: "series"},
  });
  if (shouldHidePublicWeb(loaded.content)) return {kind: "not-found"};
  const canonicalUrl = PUBLIC_URLS.webSeries(
    series.kind,
    series.slug,
    new URL(request.url).origin,
  );
  return {
    kind: "page",
    layout: await buildLandingLayout(runtimeEnv, request, loaded, {
      canonicalUrl,
      description: series.description ?? series.name,
      title: series.name,
    }),
    status: 200,
  };
}
