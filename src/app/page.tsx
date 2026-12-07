import Link from "next/link";

import { Cover } from "@/components/cover";
import { READ_LABELS } from "@/components/read-status";
import { getDb } from "@/db/client";
import { listAlbums, READ_STATUSES, type ReadStatus, type ShelfFilters, type ShelfSort } from "@/lib/albums";
import { cardTitle } from "@/lib/display";

const OWNED_OPTIONS: [ShelfFilters["owned"] | undefined, string][] = [
  [undefined, "Alles"],
  ["yes", "In bezit"],
  ["no", "Gezocht"],
];
const READ_OPTIONS: [ReadStatus | undefined, string][] = [
  [undefined, "Alles"],
  ["unread", "Nog niet gelezen"],
  ["reading", "Bezig"],
  ["read", "Gelezen"],
];
const SORT_OPTIONS: [ShelfSort | undefined, string][] = [
  [undefined, "Reeks"],
  ["added", "Laatst toegevoegd"],
];

export default async function ShelfPage({ searchParams }: PageProps<"/">) {
  const params = await searchParams;
  const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
  const query = str(params.q);
  const owned = ["yes", "no"].includes(str(params.bezit)) ? (str(params.bezit) as "yes" | "no") : undefined;
  const readStatus = (READ_STATUSES as readonly string[]).includes(str(params.gelezen))
    ? (str(params.gelezen) as ReadStatus)
    : undefined;
  const sort: ShelfSort | undefined = str(params.volgorde) === "toegevoegd" ? "added" : undefined;

  const shelf = listAlbums(getDb(), { q: query, owned, readStatus, sort });
  const hasFilter = query !== "" || owned !== undefined || readStatus !== undefined;

  const href = (patch: { bezit?: string; gelezen?: string; volgorde?: ShelfSort }) => {
    const p = new URLSearchParams();
    if (query) p.set("q", query);
    const bezit = "bezit" in patch ? patch.bezit : owned;
    const gelezen = "gelezen" in patch ? patch.gelezen : readStatus;
    if (bezit) p.set("bezit", bezit);
    if (gelezen) p.set("gelezen", gelezen);
    if (("volgorde" in patch ? patch.volgorde : sort) === "added") p.set("volgorde", "toegevoegd");
    const qs = p.toString();
    return qs ? `/?${qs}` : "/";
  };

  return (
    <div className="flex flex-col gap-6">
      <form role="search" className="flex gap-2">
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Zoek op reeks, titel, auteur, uitgever of ISBN"
          className="w-full rounded-md border border-line bg-card px-3 py-2 text-sm outline-none focus:border-accent"
        />
        {owned && <input type="hidden" name="bezit" value={owned} />}
        {readStatus && <input type="hidden" name="gelezen" value={readStatus} />}
        {sort && <input type="hidden" name="volgorde" value="toegevoegd" />}
        <button
          type="submit"
          className="rounded-md border border-line px-3 py-2 text-sm hover:bg-card"
        >
          Zoek
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <Chips label="Bezit" options={OWNED_OPTIONS} current={owned} href={(v) => href({ bezit: v })} />
        <Chips label="Gelezen" options={READ_OPTIONS} current={readStatus} href={(v) => href({ gelezen: v })} />
        <Chips label="Volgorde" options={SORT_OPTIONS} current={sort} href={(v) => href({ volgorde: v })} />
      </div>

      <p className="text-sm text-muted">
        {shelf.length} {shelf.length === 1 ? "album" : "albums"}
        {query && (
          <>
            {" "}
            voor <span className="text-ink">“{query}”</span>
          </>
        )}
        {hasFilter && (
          <>
            {" "}
            ·{" "}
            <Link href={sort === "added" ? "/?volgorde=toegevoegd" : "/"} className="underline">
              wis filters
            </Link>
          </>
        )}
      </p>

      {shelf.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line p-12 text-center text-sm text-muted">
          {hasFilter ? (
            "Niets gevonden."
          ) : (
            <>
              Nog geen albums.{" "}
              <Link href="/albums/new" className="text-accent underline">
                Voeg je eerste album toe.
              </Link>
            </>
          )}
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {shelf.map((album) => (
            <li key={album.id}>
              <Link href={`/albums/${album.slug}`} className="group flex flex-col gap-2">
                <div className="relative">
                  <Cover
                    coverFile={album.coverFile}
                    title={cardTitle(album)}
                    seriesTitle={album.seriesTitle}
                    number={album.number}
                    wanted={!album.owned}
                  />
                  <ReadBadge status={album.readStatus} />
                </div>
                <div className="min-w-0">
                  {album.coverFile ? (
                    <>
                      <p className="truncate text-xs text-muted">
                        {album.seriesTitle}
                        {album.number !== null && ` · ${album.number}`}
                      </p>
                      <p className="truncate text-sm font-medium group-hover:text-accent">{cardTitle(album)}</p>
                    </>
                  ) : (
                    // The placeholder already shows series, title and number; say them once, for screen readers.
                    <p className="sr-only">
                      {album.seriesTitle}
                      {album.number !== null && ` ${album.number}`}: {cardTitle(album)}
                    </p>
                  )}
                  <p className="truncate text-xs text-muted">
                    {!album.owned && <span className="font-medium text-accent">Gezocht</span>}
                    {!album.owned && (album.publisher || album.year) && " · "}
                    {[album.publisher, album.year].filter(Boolean).join(", ")}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Chips<T extends string | undefined>({
  label,
  options,
  current,
  href,
}: {
  label: string;
  options: [T, string][];
  current: T;
  href: (value: T) => string;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="mr-1 text-xs uppercase tracking-wider text-muted">{label}</span>
      {options.map(([value, text]) => (
        <Link
          key={text}
          href={href(value)}
          aria-current={value === current ? "true" : undefined}
          className={`rounded-full border px-2.5 py-0.5 text-xs transition ${
            value === current ? "border-accent bg-accent text-white" : "border-line bg-card text-muted hover:text-ink"
          }`}
        >
          {text}
        </Link>
      ))}
    </div>
  );
}

/** Read status on the cover: nothing while unread, so only the albums you started or finished stand out. */
function ReadBadge({ status }: { status: ReadStatus }) {
  if (status === "unread") return null;
  const read = status === "read";
  return (
    <span
      title={READ_LABELS[status]}
      className={`absolute bottom-2 left-2 inline-flex h-6 items-center justify-center rounded-full px-2 text-[11px] font-medium leading-none ${
        read ? "bg-green-700 text-white dark:bg-green-500 dark:text-black" : "border border-accent bg-card text-accent"
      }`}
    >
      {read ? "✓" : "Bezig"}
      <span className="sr-only">{read ? " Gelezen" : " met lezen"}</span>
    </span>
  );
}
