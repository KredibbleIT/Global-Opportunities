/**
 * WebsiteCard: how a curated listing's copy on the website stands, on the listing page (GOD-T112 follow-up).
 *
 * - The main line: the website has the latest changes (published, or as a draft), the listing is not sent yet and why, or the
 *   website was not updated.
 * - When the website refused the listing or its picture: the reason as the API reported it, in the danger tone with an alert icon
 *   (colour is never the only signal). Saving the listing again tries again, the pictures included.
 * - The WordPress ID and when the API last tried.
 * Shown only when the API sent a status (real mode); sample listings have none.
 *
 * Props: status (the listing's website status), published (the listing's own status here)
 */
import { AlertCircle, Info } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { websiteSummary, type ListingWebsiteStatus } from "@/lib/website-sync";
import { InfoCard } from "@/components/detail/InfoCard";
import { KeyValueList } from "@/components/ui/KeyValueList";

/** One refusal from the website: an alert icon and the text. */
function Problem({ testId, children }: { testId: string; children: string }) {
  return (
    <p data-testid={testId} className="body-sm mt-3 flex min-w-0 items-start gap-2 text-danger">
      <AlertCircle size={16} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0" />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}

export function WebsiteCard({ status, published }: { status: ListingWebsiteStatus; published: boolean }) {
  const hasFacts = Boolean(status.wordpressId || status.lastAttemptAt);
  return (
    <InfoCard title="Website">
      <p data-testid="website-status" className="input-text text-ink">
        {websiteSummary(status, published)}
      </p>
      {status.state === "failed" && status.reason && <Problem testId="website-error">{`The website said: ${status.reason}`}</Problem>}
      {status.pictureError && (
        <Problem testId="website-picture-error">{`The picture was not sent: ${status.pictureError} Save the listing again to try again.`}</Problem>
      )}
      {/* The website took the listing but left something out (a country not on its list): worth knowing, not an error. */}
      {status.note && (
        <p data-testid="website-note" className="body-sm mt-3 flex min-w-0 items-start gap-2 text-ink">
          <Info size={16} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0 text-muted" />
          <span className="min-w-0 break-words">{status.note}</span>
        </p>
      )}
      {hasFacts && (
        <div className="mt-4">
          <KeyValueList
            items={[
              { label: "WordPress ID", value: status.wordpressId },
              { label: "Last attempt", value: status.lastAttemptAt ? formatDateTime(status.lastAttemptAt) : undefined },
            ]}
          />
        </div>
      )}
    </InfoCard>
  );
}
