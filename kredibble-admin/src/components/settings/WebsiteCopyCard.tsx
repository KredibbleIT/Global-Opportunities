"use client";

/**
 * WebsiteCopyCard: Settings > Integrations, "Website listings" (GOD-T85). Real mode only: it reads the live website.
 *
 * The website held listings the app did not, because the website team posted straight into WordPress. This card shows the
 * tally (listings on the website, already in the app, to copy, skipped) and copies the missing ones into the app.
 *
 * - On open it asks the API for the plan (GET /admin/sync/website-copy): nothing is written.
 * - Skipped listings are listed with the reason (no category on the website, or a category the app has no type for), so the
 *   website team can fix them; running the copy again later picks them up.
 * - "Copy N listings" asks first, then copies in batches of 10 (POST, again until nothing remains), with a progress bar.
 *   Copied listings are published and vetted in the app straight away, linked to their website posts; nothing is sent to the
 *   website. A listing that fails is reported with the reason and left out of the rest of the run.
 * - Afterwards it lists what failed and the notes for staff (a description with content the app cannot show), then reads
 *   the plan again.
 */
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";
import { MiniStat } from "@/components/ui/MiniStat";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { useToast } from "@/components/ui/Toast";
import { copyWebsiteListingsApi, getWebsiteCopyPlanApi, type WebsiteCopyBatch } from "@/lib/api";
import { useAsync } from "@/lib/use-async";

const BATCH_SIZE = 10;

type RunResult = { copied: number; failed: WebsiteCopyBatch["failed"]; notes: { title: string; note: string }[] };

const listingWord = (count: number) => (count === 1 ? "listing" : "listings");

export function WebsiteCopyCard() {
  const toast = useToast();
  const { confirm, dialog } = useConfirmDialog();
  const { data: plan, error, reload } = useAsync(getWebsiteCopyPlanApi);
  const loadError = error ? error.message || "The website could not be read." : null;
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<RunResult | null>(null);

  /** Copies batch after batch until nothing is left; a failed listing is left out of the rest of the run. */
  const run = async (total: number) => {
    const failed: WebsiteCopyBatch["failed"] = [];
    const notes: RunResult["notes"] = [];
    let copied = 0;
    setResult(null);
    setProgress({ done: 0, total });
    try {
      for (let remaining = total; remaining > 0; ) {
        const batch = await copyWebsiteListingsApi({ limit: BATCH_SIZE, exclude: failed.map((entry) => entry.wordpressId) });
        copied += batch.copied.length;
        failed.push(...batch.failed);
        for (const entry of batch.copied) for (const note of entry.notes) notes.push({ title: entry.title, note });
        setProgress({ done: copied + failed.length, total });
        if (batch.copied.length === 0 && batch.failed.length === 0) break; // nothing moved: stop rather than loop
        remaining = batch.remaining;
      }
    } catch (error) {
      toast.error(`The copy stopped after ${copied} ${listingWord(copied)}: ${error instanceof Error ? error.message : "please try again."}`);
    }
    setProgress(null);
    setResult({ copied, failed, notes });
    if (copied > 0) toast.success(`${copied} ${listingWord(copied)} ${copied === 1 ? "was" : "were"} copied from the website.`);
    reload();
  };

  const startCopy = () => {
    if (!plan || plan.toCopy.length === 0) return;
    const count = plan.toCopy.length;
    confirm({
      title: `Copy ${count} ${listingWord(count)} from the website?`,
      description: (
        <>
          They appear in the app straight away, published and vetted, because they are already live on the website. Each one stays linked to
          its website post, and nothing is changed on the website now. Pictures are copied too. It takes about a minute for every 30 listings.
        </>
      ),
      confirmLabel: `Copy ${count} ${listingWord(count)}`,
      tone: "neutral",
      onConfirm: () => void run(count),
    });
  };

  const copying = progress !== null;

  return (
    <Card as="section" ariaLabel="Website listings">
      <div data-testid="website-copy">
        <CardHeader
          title="Website listings"
          subtitle="Listings posted straight into WordPress are not in the app. Copy them here so the app and the website list the same opportunities. From now on, post listings from the admin: it publishes them to the website."
        />

        {loadError && (
          <div className="flex flex-wrap items-center gap-3">
            <p data-testid="website-copy-error" className="body-sm text-danger">
              {loadError}
            </p>
            <Button variant="secondary" onClick={reload}>
              Try again
            </Button>
          </div>
        )}

        {!plan && !loadError && <p className="body-sm text-muted">Reading the website…</p>}

        {plan && (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="website-copy-tally">
              <MiniStat value={plan.website} label="On the website" />
              <MiniStat value={plan.inApp} label="Already in the app" />
              <MiniStat value={plan.toCopy.length} label="To copy" />
              <MiniStat value={plan.skipped.length} label="Skipped" />
            </div>

            {plan.skipped.length > 0 && (
              <details className="mt-4" data-testid="website-copy-skipped">
                <summary className="body-sm cursor-pointer font-semibold text-ink">
                  {plan.skipped.length} skipped: the website team can fix these, then copy again
                </summary>
                <ul className="body-sm mt-2 space-y-1 text-ink">
                  {plan.skipped.map((entry) => (
                    <li key={entry.wordpressId}>
                      <span className="font-semibold">{entry.title}</span>. {entry.reason}
                    </li>
                  ))}
                </ul>
              </details>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Button onClick={startCopy} disabled={copying || plan.toCopy.length === 0} loading={copying} data-testid="website-copy-start">
                {plan.toCopy.length === 0 ? "Nothing to copy" : `Copy ${plan.toCopy.length} ${listingWord(plan.toCopy.length)}`}
              </Button>
              {copying && progress && (
                <div className="min-w-0 flex-1 basis-60">
                  <ProgressBar value={progress.total ? progress.done / progress.total : null} label="Copying listings from the website" valueText={`${progress.done} of ${progress.total}`} />
                  <p className="caption mt-1" data-testid="website-copy-progress">
                    Copied {progress.done} of {progress.total}…
                  </p>
                </div>
              )}
            </div>
          </>
        )}

        {result && (
          <div className="mt-4 space-y-2" data-testid="website-copy-result">
            <p className="body-sm text-ink">
              {result.copied} {listingWord(result.copied)} copied
              {result.failed.length > 0 ? `; ${result.failed.length} could not be copied:` : "."}
            </p>
            {result.failed.length > 0 && (
              <ul className="body-sm space-y-1 text-danger">
                {result.failed.map((entry) => (
                  <li key={entry.wordpressId}>
                    <span className="font-semibold">{entry.title}</span>: {entry.reason}
                  </li>
                ))}
              </ul>
            )}
            {result.notes.length > 0 && (
              <details>
                <summary className="body-sm cursor-pointer font-semibold text-ink">
                  {result.notes.length} {result.notes.length === 1 ? "note" : "notes"} to check before saving these listings in the admin
                </summary>
                <ul className="body-sm mt-2 space-y-1 text-ink">
                  {result.notes.map((entry, index) => (
                    <li key={`${entry.title}-${index}`}>
                      <span className="font-semibold">{entry.title}</span>: {entry.note}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}
      </div>
      {dialog}
    </Card>
  );
}
