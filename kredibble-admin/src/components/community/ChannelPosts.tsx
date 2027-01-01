"use client";

/**
 * ChannelPosts: what people posted in a channel's feed in the app, for moderation. These are not the group chat (see ChannelChat):
 * the two are separate in the app and on the server.
 *
 * - Each post shows its author, date, title, text, pictures and links, and a Flagged badge when it was flagged. The server sends
 *   flagged posts first.
 * - "Remove post" (people who may edit channels) asks first, then deletes the post for everyone in the app.
 *
 * Data: GET /admin/community/channels/:id/posts (20 at a time, "Show more" loads the rest) and DELETE .../posts/:postId.
 */
import { useCallback, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { deleteCommunityChannelPost, getCommunityChannelPosts, type ChannelPost } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/Button";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";
import { IconButton } from "@/components/ui/IconButton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/Toast";

const PAGE_SIZE = 20;

/** The pictures of a post; older posts kept a single one in `bannerImage`. */
const picturesOf = (post: ChannelPost): string[] => (post.images?.length ? post.images : post.bannerImage ? [post.bannerImage] : []);

/** The post's links, web addresses only, so stored text can never become another kind of link. */
const linksOf = (post: ChannelPost): { href: string; label: string }[] =>
  [
    { href: post.videoUrl, label: "Video" },
    { href: post.link, label: post.linkText || post.link },
  ].filter((entry): entry is { href: string; label: string } => /^https?:\/\//i.test(entry.href ?? ""));

export function ChannelPosts({ channelId, canRemove }: { channelId: string; canRemove: boolean }) {
  const toast = useToast();
  const { confirm, dialog } = useConfirmDialog();
  const [posts, setPosts] = useState<ChannelPost[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const loadFirst = useCallback(async () => {
    try {
      const page = await getCommunityChannelPosts(channelId, { page: 1, limit: PAGE_SIZE });
      setPosts(page.data);
      setTotal(page.meta?.total ?? page.data.length);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the posts.");
    }
  }, [channelId]);

  useEffect(() => {
    // Defer the first load so no state is set synchronously inside the effect.
    const first = window.setTimeout(loadFirst, 0);
    return () => window.clearTimeout(first);
  }, [loadFirst]);

  const showMore = async () => {
    const shown = posts ?? [];
    setLoadingMore(true);
    try {
      // Removing posts moves the rest up a place, so this can overlap what is shown; posts already on screen are left out.
      const page = await getCommunityChannelPosts(channelId, { page: Math.floor(shown.length / PAGE_SIZE) + 1, limit: PAGE_SIZE });
      const known = new Set(shown.map((post) => post.id));
      setPosts([...shown, ...page.data.filter((post) => !known.has(post.id))]);
      setTotal(page.meta?.total ?? total);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load more posts.");
    } finally {
      setLoadingMore(false);
    }
  };

  const remove = (post: ChannelPost) =>
    confirm({
      title: "Remove this post?",
      description: (
        <>
          The post by <strong className="text-ink">{post.authorName}</strong> ({formatDate(post.createdAt)}) will be deleted for everyone in the app, with its reactions and responses. This
          cannot be undone.
        </>
      ),
      confirmLabel: "Remove post",
      tone: "danger",
      onConfirm: async () => {
        try {
          await deleteCommunityChannelPost(channelId, post.id);
          setPosts((current) => current?.filter((entry) => entry.id !== post.id) ?? current);
          setTotal((current) => Math.max(0, current - 1));
          toast.success(`The post by ${post.authorName} was removed.`);
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Could not remove this post.");
        }
      },
    });

  if (error) {
    return (
      <div className="space-y-3">
        <p className="body-sm text-danger">{error}</p>
        <Button variant="secondary" onClick={loadFirst}>
          Try again
        </Button>
      </div>
    );
  }
  if (posts === null) return <p className="body-sm text-muted">Loading posts…</p>;

  return (
    <div className="space-y-4">
      {posts.length === 0 && total === 0 && <p className="body-sm text-muted">Nobody has posted in this channel&apos;s feed yet.</p>}
      <ul className="space-y-3" aria-label="Feed posts">
        {posts.map((post) => {
          const pictures = picturesOf(post);
          const links = linksOf(post);
          return (
            <li key={post.id} className={`rounded-control border p-4 ${post.flagged ? "border-danger" : "border-line"}`}>
              <div className="mb-2 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="body-sm font-semibold text-ink">{post.authorName}</p>
                  <p className="caption">{formatDate(post.createdAt)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {post.flagged && <StatusBadge status="flagged" />}
                  {canRemove && <IconButton label={`Remove post by ${post.authorName}`} icon={Trash2} tone="danger" onClick={() => remove(post)} />}
                </div>
              </div>
              {post.title && <p className="input-text font-semibold break-words text-ink">{post.title}</p>}
              {post.body && <p className="input-text break-words whitespace-pre-wrap text-ink">{post.body}</p>}
              {pictures.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {pictures.map((src, index) => (
                    // A plain img: the pictures are on the API's own storage, which next/image is not set up for.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={src} src={src} alt={`Picture ${index + 1} in the post by ${post.authorName}`} loading="lazy" className="h-32 w-auto max-w-full rounded-control object-cover" />
                  ))}
                </div>
              )}
              {links.map((entry) => (
                <p key={entry.href} className="body-sm mt-2 break-all">
                  <a href={entry.href} target="_blank" rel="noopener noreferrer" className="font-semibold text-purple-700 hover:underline">
                    {entry.label}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </p>
              ))}
            </li>
          );
        })}
      </ul>
      {posts.length < total && (
        <Button variant="secondary" onClick={showMore} disabled={loadingMore}>
          {loadingMore ? "Loading…" : "Show more posts"}
        </Button>
      )}
      {dialog}
    </div>
  );
}
