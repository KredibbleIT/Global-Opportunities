/**
 * News service: the articles on the app's News page (/news).
 *
 * Two kinds of article share the feed: the ones the desk writes here (source "kredibble"), which can be edited and deleted, and the ones the
 * server imports from Insight Ghana and The African Journal, which come from those websites and can only be hidden from the app.
 * Real mode only: there are no sample articles, so mock mode shows an empty list.
 */
import {
  createNewsArticleApi, deleteNewsArticleApi, getAdminNewsApi, getAdminNewsItemApi, moderateNewsItemApi, updateNewsArticleApi, uploadNewsImage,
  ApiError, type NewsArticleInput, type NewsItemRecord, type NewsSource,
} from "@/lib/api";
import { fetchAll, isRecordId, orMissing, uploadableImageFile } from "./api-helpers";
import { isMockMode } from "./mock-mode";

export type NewsRow = NewsItemRecord;

export const NEWS_SOURCE_LABELS: Record<NewsSource, string> = {
  kredibble: "Global Opportunity Desk",
  insight_ghana: "Insight Ghana",
  african_journal: "The African Journal",
};

/** True for an article the desk wrote (the only kind that can be edited or deleted). */
export const isOwnArticle = (row: NewsRow): boolean => row.source === "kredibble";

/** The status the list shows: an article is in the app (published) or kept out of it (hidden). */
export const newsStatus = (row: NewsRow): "published" | "hidden" => (row.hidden ? "hidden" : "published");

/** Every article, newest first. */
export async function loadNewsRows(): Promise<NewsRow[]> {
  if (isMockMode()) return [];
  return fetchAll((page, limit) => getAdminNewsApi({ page, limit }));
}

/** One article, or undefined when there is no such article. */
export async function loadNewsItem(id: string): Promise<NewsRow | undefined> {
  if (isMockMode() || !isRecordId(id)) return undefined;
  return getAdminNewsItemApi(id).catch(orMissing<NewsRow>);
}

/** What the editor holds: the writing, and the picture as a data: URL (a new pick) or the saved URL. */
export interface NewsDraft {
  title: string;
  summary: string;
  content: string;
  link: string;
  image: string | undefined;
  /** The "Visible in the app" switch, the other way round. */
  hidden: boolean;
}

/** A picked picture (data: URL) is uploaded and replaced by its URL; a URL already stored is kept; no picture clears it. */
async function pictureUrl(image: string | undefined): Promise<string> {
  if (!image) return "";
  if (!image.startsWith("data:")) return image;
  return (await uploadNewsImage(await uploadableImageFile(image, "news-picture"))).url;
}

/** Creates the article (id null) or saves changes to it. */
export async function saveNewsArticle(id: string | null, draft: NewsDraft): Promise<NewsRow> {
  const input: NewsArticleInput = {
    title: draft.title.trim(),
    summary: draft.summary.trim(),
    content: draft.content.trim(),
    link: draft.link.trim(),
    imageUrl: await pictureUrl(draft.image),
    hidden: draft.hidden,
  };
  return id === null ? createNewsArticleApi(input) : updateNewsArticleApi(id, input);
}

/** Shows or hides an article that was imported (the only change allowed on one). */
export const setNewsHidden = (id: string, hidden: boolean): Promise<NewsRow> => moderateNewsItemApi(id, { hidden });

export const deleteNewsArticle = (id: string) => deleteNewsArticleApi(id);

/** A readable reason from a failed save. */
export const newsErrorMessage = (error: unknown): string => (error instanceof ApiError || error instanceof Error ? error.message : "Something went wrong.");
