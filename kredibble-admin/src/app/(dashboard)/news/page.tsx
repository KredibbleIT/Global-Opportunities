"use client";

/**
 * News: the articles shown on the News page of the app. Same layout as Career resources (the shared list template).
 * The feed has two kinds of article: the ones the desk writes here (edited on their own page) and the ones imported from Insight Ghana
 * and The African Journal, which can only be hidden from the app. Data: lib/services/news.ts. "New article" is the primary action,
 * for anyone who can edit this screen (the same access as Social).
 */
import { useState } from "react";
import { Newspaper, Plus } from "lucide-react";
import { RequireAccess } from "@/components/access/RequireAccess";
import { useRoles } from "@/components/access/RoleProvider";
import { DataTable } from "@/components/list/DataTable";
import { EmptyAction } from "@/components/list/EmptyAction";
import { ListPage } from "@/components/list/ListPage";
import { TableToolbar } from "@/components/list/TableToolbar";
import type { Column } from "@/components/list/types";
import { formatDate } from "@/lib/format";
import { pluralize } from "@/lib/plural";
import { loadNewsRows, newsStatus, NEWS_SOURCE_LABELS, type NewsRow } from "@/lib/services/news";
import { useListData } from "@/lib/use-list-data";

const COLUMNS: Column<NewsRow>[] = [
  {
    key: "title",
    header: "Title",
    type: "primary",
    width: "42%",
    title: (r) => r.title,
    titleLines: 2,
    // A 36px thumbnail when the article has a picture, otherwise a news tile.
    leading: (r) => ({ icon: Newspaper, imageSrc: r.imageUrl || undefined }),
  },
  { key: "source", header: "Source", type: "text", width: "20%", value: (r) => NEWS_SOURCE_LABELS[r.source] ?? r.source },
  { key: "date", header: "Date", type: "text", width: "16%", value: (r) => (r.publishedAt ? formatDate(r.publishedAt) : "—") },
  { key: "status", header: "Status", type: "status", width: "22%", status: (r) => newsStatus(r) },
];

type SourceFilter = "all" | NewsRow["source"];
const FILTER_LABELS: Record<SourceFilter, string> = {
  all: "All",
  kredibble: "Written by the desk",
  insight_ghana: "Insight Ghana",
  african_journal: "The African Journal",
};

export default function NewsListPage() {
  return (
    <RequireAccess screen="social">
      <NewsList />
    </RequireAccess>
  );
}

function NewsList() {
  const { can } = useRoles();
  const canEdit = can("social", "edit");
  const { rows, isLoading, error, retry } = useListData(loadNewsRows);
  const [source, setSource] = useState<SourceFilter>("all");
  const [search, setSearch] = useState("");
  const all = rows ?? [];
  const hiddenCount = all.filter((r) => r.hidden).length;
  const term = search.trim().toLowerCase();
  const searched = all.filter((r) => !term || r.title.toLowerCase().includes(term));
  const visible = source === "all" ? searched : searched.filter((r) => r.source === source);
  const options = (Object.keys(FILTER_LABELS) as SourceFilter[]).map((value) => ({
    value,
    label: FILTER_LABELS[value],
    count: rows ? (value === "all" ? searched.length : searched.filter((r) => r.source === value).length) : undefined,
  }));

  return (
    <ListPage
      title="News"
      subtitle={
        rows
          ? `Articles shown on the News page of the app. ${pluralize(hiddenCount, "article")} hidden from the app.`
          : "Articles shown on the News page of the app."
      }
      action={canEdit ? { label: "New article", href: "/news/new", icon: Plus } : undefined}
      toolbar={
        <TableToolbar
          search={{ value: search, onChange: setSearch, placeholder: "Search by title", label: "Search articles" }}
          filters={{ options, value: source, onChange: setSource, label: "Filter by source" }}
        />
      }
    >
      <DataTable
        label="News articles"
        columns={COLUMNS}
        rows={visible}
        getRowKey={(r) => r.id}
        getRowHref={(r) => `/news/${r.id}`}
        loading={isLoading}
        error={error}
        onRetry={retry}
        isFiltered={source !== "all" || term !== ""}
        resetKey={`${source}|${term}`}
        emptyNoData={{
          icon: Newspaper,
          title: "No articles yet",
          description: "Write the first article and it shows on the News page of the app.",
          action: canEdit ? <EmptyAction href="/news/new" label="Add your first article" /> : undefined,
        }}
        emptyNoResults={{ icon: Newspaper, title: "No articles match", description: "Try another source or search." }}
      />
    </ListPage>
  );
}
