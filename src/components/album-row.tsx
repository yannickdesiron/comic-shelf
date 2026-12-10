import Link from "next/link";

import type { ReadStatus, ShelfAlbum } from "@/lib/albums";
import { cardTitle } from "@/lib/display";

import { READ_LABELS } from "./read-status";

/** One line per album: number, title, and whether you still look for it or have read it. */
export function AlbumRow({ album, showSeries = false }: { album: ShelfAlbum; showSeries?: boolean }) {
  return (
    <Link
      href={`/albums/${album.slug}`}
      className={`flex items-center gap-3 px-3 py-2 text-sm hover:bg-paper ${album.owned ? "" : "bg-paper"}`}
    >
      <span className="w-8 shrink-0 text-right font-mono text-accent">{album.number ?? "–"}</span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate ${album.owned ? "font-medium" : "text-muted"}`}>{cardTitle(album)}</span>
        {showSeries && <span className="block truncate text-xs text-muted">{album.seriesTitle}</span>}
      </span>
      {!album.owned && <span className="shrink-0 text-xs font-medium text-accent">Gezocht</span>}
      <ReadBadge status={album.readStatus} />
    </Link>
  );
}

/** Read status: nothing while unread, so only the albums you started or finished stand out. */
export function ReadBadge({ status, className = "" }: { status: ReadStatus; className?: string }) {
  if (status === "unread") return null;
  const read = status === "read";
  return (
    <span
      title={READ_LABELS[status]}
      className={`inline-flex h-6 shrink-0 items-center justify-center rounded-full px-2 text-[11px] font-medium leading-none ${
        read ? "bg-green-700 text-white dark:bg-green-500 dark:text-black" : "border border-accent bg-card text-accent"
      } ${className}`}
    >
      {read ? "✓" : "Bezig"}
      <span className="sr-only">{read ? " Gelezen" : " met lezen"}</span>
    </span>
  );
}
