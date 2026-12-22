"use client";

/**
 * News editor: New article (/news/new) and Edit article (/news/[id]). Same layout as the Career resources editor (the shared form system).
 *
 * - An article the desk writes: Title (required), Summary (optional), Body (required, plain text: a blank line starts a new paragraph), a
 *   "Visible in the app" switch (off keeps it out of the app), an optional "Link to read more" and an optional cover picture. It can be deleted.
 * - An article imported from Insight Ghana or The African Journal comes from that website, so its text is shown as it is and only the
 *   "Visible in the app" switch can change. It cannot be deleted: hiding it keeps it from coming back.
 * Behaviour: errors show after a field is left and on submit; Save shows a spinner, then a toast and back to the list; leaving with unsaved
 * changes asks first. Data: lib/services/news.ts.
 */
import { useCallback, useRef, useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import { Trash2 } from "lucide-react";
import { RequireAccess } from "@/components/access/RequireAccess";
import { useRoles } from "@/components/access/RoleProvider";
import { DetailError, DetailNotFound, DetailSkeleton } from "@/components/detail/DetailStates";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field } from "@/components/ui/form/Field";
import { FileDrop } from "@/components/ui/form/FileDrop";
import { Input } from "@/components/ui/form/Input";
import { StickyActionBar } from "@/components/ui/form/StickyActionBar";
import { Switch } from "@/components/ui/form/Switch";
import { Textarea } from "@/components/ui/form/Textarea";
import { focusFirstInvalid, useTouched } from "@/components/ui/form/use-touched";
import { useUnsavedGuard } from "@/components/ui/form/use-unsaved-guard";
import { useToast } from "@/components/ui/Toast";
import { useBreadcrumbLabel } from "@/lib/breadcrumb-label";
import { formatDate } from "@/lib/format";
import {
  deleteNewsArticle, isOwnArticle, loadNewsItem, newsErrorMessage, NEWS_SOURCE_LABELS, saveNewsArticle, setNewsHidden,
  type NewsDraft, type NewsRow,
} from "@/lib/services/news";
import { useAsync } from "@/lib/use-async";

const LIST_HREF = "/news";
const WEB_LINK = /^https?:\/\/[^\s"'<>]+$/i;

const EMPTY_DRAFT: NewsDraft = { title: "", summary: "", content: "", link: "", image: undefined, hidden: false };

/** The required-field rules (each must have text once trimmed), and a link must be a web address. */
function validate(form: NewsDraft) {
  const errors: Partial<Record<"title" | "content" | "link", string>> = {};
  if (!form.title.trim()) errors.title = "Enter a title.";
  if (!form.content.trim()) errors.content = "Enter the article body.";
  if (form.link.trim() && !WEB_LINK.test(form.link.trim())) errors.link = "The link must start with https:// or http://.";
  return errors;
}

export default function NewsEditorPage() {
  return (
    <RequireAccess screen="social">
      <NewsEditorLoader />
    </RequireAccess>
  );
}

/** Loads the article (unless it is new), then shows the form with it. */
function NewsEditorLoader() {
  const { id } = useParams<{ id: string }>();
  const { can } = useRoles();
  const isNew = id === "new";
  // Wrapped in an object: useAsync's data is null while loading, so "no such article" needs its own value.
  const load = useCallback(async () => ({ item: isNew ? undefined : await loadNewsItem(id) }), [id, isNew]);
  const loaded = useAsync(load);

  useBreadcrumbLabel(isNew ? "New article" : loaded.data ? (loaded.data.item?.title ?? "Not found") : undefined);

  if (isNew) {
    // Without edit access there is nothing to do on a new article: back to the list.
    return can("social", "edit") ? <NewsEditor existing={null} /> : <DetailNotFound noun="Page" listLabel="News" listHref={LIST_HREF} />;
  }
  if (loaded.isLoading) return <DetailSkeleton />;
  if (loaded.error || !loaded.data) return <DetailError message={loaded.error?.message ?? "Could not load this article."} onRetry={loaded.reload} />;
  if (!loaded.data.item) return <DetailNotFound noun="Article" listLabel="News" listHref={LIST_HREF} />;
  return <NewsEditor existing={loaded.data.item} />;
}

/** The form itself. `existing` null creates a new article; otherwise it is the saved article being edited. */
function NewsEditor({ existing }: { existing: NewsRow | null }) {
  const { can } = useRoles();
  const canEdit = can("social", "edit");
  const isNew = existing === null;
  const imported = existing !== null && !isOwnArticle(existing);
  const readOnlyText = imported || !canEdit;

  const initial: NewsDraft = existing
    ? { title: existing.title, summary: existing.summary ?? "", content: existing.content ?? "", link: existing.link ?? "", image: existing.imageUrl || undefined, hidden: existing.hidden }
    : EMPTY_DRAFT;

  const [form, setForm] = useState<NewsDraft>(initial);
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const { show, touch, touchAll } = useTouched();
  const toast = useToast();
  const { confirm, dialog: confirmDialog } = useConfirmDialog();

  const dirty = (Object.keys(form) as (keyof NewsDraft)[]).some((key) => form[key] !== initial[key]);
  const guard = useUnsavedGuard(dirty && !saving);
  const errors = readOnlyText ? {} : validate(form);

  const set = <K extends keyof NewsDraft>(key: K, value: NewsDraft[K]) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canEdit) return;
    touchAll();
    if (Object.keys(errors).length > 0) {
      focusFirstInvalid(formRef.current);
      return;
    }
    setSaving(true);
    try {
      if (imported) await setNewsHidden(existing.id, form.hidden);
      else await saveNewsArticle(existing?.id ?? null, form);
    } catch (saveError) {
      setSaving(false);
      toast.error(`The article could not be saved: ${newsErrorMessage(saveError)}`);
      return;
    }
    toast.success(isNew ? (form.hidden ? "The draft was saved. It is not in the app yet." : "The article is published in the app.") : "Your changes were saved.");
    guard.leaveNow(LIST_HREF);
  };

  const remove = () => {
    if (!existing) return;
    confirm({
      title: "Delete this article?",
      description: `"${existing.title}" is removed from the app and cannot be brought back.`,
      confirmLabel: "Delete article",
      onConfirm: async () => {
        try {
          await deleteNewsArticle(existing.id);
        } catch (deleteError) {
          toast.error(`The article could not be deleted: ${newsErrorMessage(deleteError)}`);
          return;
        }
        toast.success("The article was deleted.");
        guard.leaveNow(LIST_HREF);
      },
    });
  };

  const saveLabel = isNew ? (form.hidden ? "Save draft" : "Publish article") : "Save changes";

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="flex flex-1 flex-col">
      <div className="mb-6">
        <h1 data-testid="page-title" className="page-title">{isNew ? "New article" : imported ? "Imported article" : "Edit article"}</h1>
        <p className="page-subtitle mt-1">
          {isNew
            ? "Write an article for the News page of the app."
            : imported
              ? `This article comes from ${NEWS_SOURCE_LABELS[existing.source]}, so its text cannot be changed here. You can hide it from the app.`
              : "Update this article on the News page of the app."}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Main column: the writing */}
        <Card className="space-y-5 lg:col-span-2">
          <Field label="Title" error={show("title") ? errors.title : undefined}>
            <Input
              large
              value={form.title}
              disabled={readOnlyText}
              onChange={(event) => set("title", event.target.value)}
              onBlur={() => touch("title")}
              placeholder="e.g. Applications open for the 2027 fellowship"
            />
          </Field>
          <Field label="Summary" optional helper="One or two sentences shown in the article list.">
            <Textarea
              rows={2}
              value={form.summary}
              disabled={readOnlyText}
              onChange={(event) => set("summary", event.target.value)}
              placeholder="e.g. Young professionals across Africa can now apply"
            />
          </Field>
          <Field
            label="Body"
            helper="Plain text, shown as typed: a blank line starts a new paragraph. No bold, links or headings."
            error={show("content") ? errors.content : undefined}
          >
            <Textarea
              rows={14}
              value={form.content}
              disabled={readOnlyText}
              onChange={(event) => set("content", event.target.value)}
              onBlur={() => touch("content")}
              placeholder="Full article body"
            />
          </Field>
          {form.content.trim() && !readOnlyText && (
            <details data-testid="body-preview" className="rounded-control border border-line px-3 py-2">
              <summary className="caption cursor-pointer font-semibold text-ink">Preview as readers will see it</summary>
              <p className="input-text mt-2 whitespace-pre-line text-ink">{form.content}</p>
            </details>
          )}
        </Card>

        {/* Side column: publishing, details, cover picture */}
        <div className="space-y-4 lg:col-span-1">
          <Card>
            <CardHeader title="Publishing" />
            <Switch
              checked={!form.hidden}
              onChange={(checked) => set("hidden", !checked)}
              label="Visible in the app"
              statusText={form.hidden ? "Hidden" : "Published"}
              description="On: shown on the News page. Off: kept out of the app."
              disabled={!canEdit}
            />
            {existing?.publishedAt && <p className="caption mt-3 text-muted">Dated {formatDate(existing.publishedAt)}.</p>}
          </Card>

          <Card>
            <CardHeader title="Details" />
            <div className="space-y-4">
              {imported ? (
                <p className="body-sm text-muted">
                  Source: {NEWS_SOURCE_LABELS[existing.source]}.
                  {existing.link && (
                    <>
                      {" "}
                      <a href={existing.link} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent-700 underline">
                        Open the original
                      </a>
                    </>
                  )}
                </p>
              ) : (
                <Field label="Link to read more" optional helper="A web page with the full story, if there is one." error={show("link") ? errors.link : undefined}>
                  <Input
                    value={form.link}
                    disabled={readOnlyText}
                    inputMode="url"
                    onChange={(event) => set("link", event.target.value)}
                    onBlur={() => touch("link")}
                    placeholder="https://"
                  />
                </Field>
              )}
            </div>
          </Card>

          {!readOnlyText && (
            <Card>
              <CardHeader title="Cover image" />
              <Field label="Image" optional helper="Shown with the article in the app.">
                <FileDrop value={form.image} onChange={(url) => set("image", url)} alt="Article cover image" />
              </Field>
            </Card>
          )}

          {existing && !imported && canEdit && (
            <Card>
              <CardHeader title="Delete article" />
              <p className="body-sm mb-3 text-muted">Removes it from the app for good. To keep it but stop showing it, switch off &ldquo;Visible in the app&rdquo; instead.</p>
              <Button type="button" variant="danger" onClick={remove}>
                <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" /> Delete article
              </Button>
            </Card>
          )}
        </div>
      </div>

      {canEdit && <StickyActionBar dirty={dirty} saving={saving} saveLabel={saveLabel} onCancel={() => guard.leave(LIST_HREF)} />}
      {guard.dialog}
      {confirmDialog}
    </form>
  );
}
