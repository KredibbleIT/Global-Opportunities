"use client";

/**
 * Community channels: every channel across the platform.
 * Built on the shared list template; this file holds the column config and the data.
 * Data: the real API (GET /admin/community/channels). In mock mode (NEXT_PUBLIC_USE_MOCKS=true) the sample channels in
 * src/lib/mock-channels.ts are shown instead.
 *
 * "Create channel" opens a small form (name, category, description, private or public). Private, invite-only channels are
 * how the Ambassadors group is made. Each row opens the channel: members and group chat.
 *
 * A flagged channel's status badge shows a flag ICON with the text "Flagged". Emoji in stored channel
 * names (e.g. a siren) are removed from the title so the marker is never an emoji.
 */
import { useCallback, useState } from "react";
import { Flag, Hash, Pencil, Plus, Trash2 } from "lucide-react";
import { getCommunityChannels } from "@/lib/api";
import { formatFollowers, stripEmoji } from "@/lib/format";
import { channels, type Channel } from "@/lib/mock-channels";
import { overlayRows, subscribeMockStore } from "@/lib/mock-store";
import { deleteChannel, saveChannelEdit } from "@/lib/services/channels";
import { isMockMode } from "@/lib/services/mock-mode";
import { useToast } from "@/components/ui/Toast";
import { useRoles } from "@/components/access/RoleProvider";
import { Kebab } from "@/components/ui/Kebab";
import { EditChannelDialog } from "@/components/community/EditChannelDialog";
import { useListData } from "@/lib/use-list-data";
import { CreateChannelDialog } from "@/components/community/CreateChannelDialog";
import { DataTable } from "@/components/list/DataTable";
import { ListPage } from "@/components/list/ListPage";
import type { Column } from "@/components/list/types";
import { Button } from "@/components/ui/Button";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";

const loadChannels = async (): Promise<Channel[]> => {
  if (isMockMode()) return overlayRows("channels", channels);
  const page = await getCommunityChannels({ limit: 100 });
  // A deleted channel is gone for good as far as the dashboard is concerned (the server keeps the record for the audit trail).
  return page.data.filter((c) => c.status !== "removed").map((c) => ({
    id: c.id,
    name: c.name,
    owner: c.visibility === "private" ? `${c.owner ?? "Not recorded"} (private)` : c.owner ?? "Not recorded",
    bio: c.bio,
    avatar: c.avatar,
    visibility: c.visibility,
    segments: c.segments,
    category: c.category,
    followers: c.memberCount ?? "",
    postsCount: c.postsCount ?? 0,
    status: c.status === "removed" || c.status === "flagged" ? c.status : "active",
    posts: [],
  }));
};

/** The columns. `edit` and `remove` (when the viewer may edit channels) add the row menu with "Edit channel" and "Delete channel". */
const columns = (edit?: (row: Channel) => void, remove?: (row: Channel) => void): Column<Channel>[] => [
  // The profile image when the channel has one, otherwise an initials avatar in the brand colours.
  { key: "channel", header: "Channel", type: "primary", width: "30%", title: (r) => stripEmoji(r.name), leading: (r) => ({ avatarName: stripEmoji(r.name), imageSrc: r.avatar }) },
  { key: "owner", header: "Owner", type: "text", width: "20%", value: (r) => r.owner },
  // A measured 0 when the source says zero, "Unavailable" when it has no figure (never a blank cell).
  { key: "followers", header: "Followers", type: "text", width: "14%", value: (r) => formatFollowers(r.followers) },
  { key: "posts", header: "Posts", type: "number", width: "10%", value: (r) => r.postsCount },
  { key: "status", header: "Status", type: "status", width: "18%", status: (r) => r.status, icon: (r) => (r.status === "flagged" ? Flag : undefined) },
  ...(edit || remove
    ? [
        {
          key: "actions",
          header: "Actions",
          type: "custom" as const,
          width: "8%",
          render: (r: Channel) => (
            <div className="relative z-10 flex justify-end focus-within:z-20 max-sm:justify-start">
              <span className="sr-only" aria-hidden="true">
                Channel actions
              </span>
              <Kebab
                label={`Channel actions for ${stripEmoji(r.name)}`}
                items={[
                  ...(edit ? [{ label: "Edit channel", icon: Pencil, onSelect: () => edit(r) }] : []),
                  ...(remove && r.status !== "removed" ? [{ label: "Delete channel", icon: Trash2, danger: true, onSelect: () => remove(r) }] : []),
                ]}
              />
            </div>
          ),
        },
      ]
    : []),
];

export default function CommunityChannelsPage() {
  const { rows, isLoading, error, retry } = useListData(loadChannels, { subscribe: subscribeMockStore });
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Channel | null>(null);
  const toast = useToast();
  const { confirm, dialog } = useConfirmDialog();
  const { can } = useRoles();
  const canEdit = can("channels", "edit");
  const closeDialog = useCallback(() => setCreating(false), []);
  // Takes a channel off the platform: it disappears for everyone in the app. Asks first.
  const removeChannel = (row: Channel) =>
    confirm({
      title: "Delete this channel?",
      description: (
        <>
          <strong className="text-ink">{stripEmoji(row.name)}</strong> (owned by {row.owner}) will be deleted. It disappears for everyone in the app, with its posts and group chat. The
          server keeps a record of it for the audit trail.
        </>
      ),
      confirmLabel: "Delete channel",
      tone: "danger",
      onConfirm: async () => {
        const result = await deleteChannel(row.id);
        if (result.ok) {
          if (!isMockMode()) retry();
          toast.success(`${stripEmoji(row.name)} was deleted.`);
        } else {
          toast.error(result.reason);
        }
      },
    });
  const flaggedCount = (rows ?? []).filter((c) => c.status === "flagged").length;

  return (
    <>
      <ListPage
        title="Community channels"
        subtitle={rows ? `All channels across the platform. ${flaggedCount} flagged for review.` : "All channels across the platform."}
        actions={
          !isMockMode() && (
            <Button icon={Plus} onClick={() => setCreating(true)}>
              Create channel
            </Button>
          )
        }
      >
        <DataTable
          label="Channels"
          columns={columns(canEdit ? setEditing : undefined, canEdit ? removeChannel : undefined)}
          rows={rows ?? []}
          getRowKey={(r) => r.id}
          getRowHref={(r) => `/community/${r.id}`}
          loading={isLoading}
          error={error}
          onRetry={retry}
          emptyNoData={{ icon: Hash, title: "No channels yet", description: "Create one, for example a private group for your ambassadors.", action: !isMockMode() ? <Button icon={Plus} onClick={() => setCreating(true)}>Create your first channel</Button> : undefined }}
          emptyNoResults={{ icon: Hash, title: "No channels match" }}
        />
      </ListPage>
      {dialog}
      <CreateChannelDialog open={creating} onClose={closeDialog} onCreated={retry} />
      {editing && (
        <EditChannelDialog
          channel={editing}
          categories={(rows ?? []).map((c) => c.category)}
          allowImage={isMockMode()}
          onClose={() => setEditing(null)}
          onSave={async (values) => {
            const result = await saveChannelEdit(editing.id, values);
            if (result.ok) {
              // Mock mode: the store already changed and the list re-reads it. Real mode: reload the list from the API.
              if (!isMockMode()) retry();
              toast.success(`${values.name} was updated.`);
              setEditing(null);
            }
            return result;
          }}
        />
      )}
    </>
  );
}
