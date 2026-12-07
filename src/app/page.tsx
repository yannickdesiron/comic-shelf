import Link from "next/link";

import { Cover } from "@/components/cover";
import { AlbumRow, ReadBadge } from "@/components/album-row";
import { getDb } from "@/db/client";
import { listAlbums, type ReadStatus, type ShelfAlbum, type ShelfSort } from "@/lib/albums";
import { cardTitle } from "@/lib/display";
import { activeFilterCount, parseShelfParams, shelfHref, type ShelfState, type ShelfView } from "@/lib/shelf-url";

const OWNED_OPTIONS: [ShelfState["owned"], string][] = [
  [undefined, "Alles"],
  ["yes", "In bezit"],
  ["no", "Gezocht"],
];
const READ_OPTIONS: [ReadStatus | undefined, string][] = [
  [undefined, "Alles"],
  ["unread", "Ongelezen"],
  ["reading", "Bezig"],
  ["read", "Gelezen"],
];
const SORT_OPTIONS: [ShelfSort | undefined, string][] = [
  [undefined, "Reeks"],
  ["added", "Laatst toegevoegd"],
];
const VIEW_OPTIONS: [ShelfView, string][] = [
  ["grid", "Kaarten"],
  ["list", "Lijst"],
];

export default async function ShelfPage({ searchParams }: PageProps<"/">) {
  const state = parseShelfParams(await searchParams);
  const { q: query, owned, readStatus, sort, view } = state;

  const shelf = listAlbums(getDb(), { q: query, owned, readStatus, sort });
  const filterCount = activeFilterCount(state);
  const hasFilter = query !== "" || filterCount > 0;
  const href = (patch: Partial<ShelfState>) => shelfHref(state, patch);

  const filters = (
    <>
      <Chips label="Bezit" options={OWNED_OPTIONS} current={owned} href={(v) => href({ owned: v })} />
      <Chips label="Gelezen" options={READ_OPTIONS} current={readStatus} href={(v) => href({ readStatus: v })} />
      <Chips label="Volgorde" options={SORT_OPTIONS} current={sort} href={(v) => href({ sort: v })} />
    </>
  );

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <form role="search" className="flex gap-2">
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Zoek reeks, titel, maker of ISBN"
          aria-label="Zoeken"
          className="w-full rounded-md border border-line bg-card px-3 py-2 text-sm outline-none focus:border-accent"
        />
        {owned && <input type="hidden" name="bezit" value={owned} />}
        {readStatus && <input type="hidden" name="gelezen" value={readStatus} />}
        {sort && <input type="hidden" name="volgorde" value="toegevoegd" />}
        {view === "list" && <input type="hidden" name="weergave" value="lijst" />}
        <button type="submit" className="rounded-md border border-line px-3 py-2 text-sm hover:bg-card">
          Zoek
        </button>
      </form>

      {/* Wide screens: the filters are always visible. */}
      <div className="hidden flex-wrap items-center gap-x-6 gap-y-2 text-sm sm:flex">{filters}</div>

      <div className="flex items-center justify-between gap-3">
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
              <Link href={shelfHref({ q: "", view, sort }, {})} className="underline">
                wis filters
              </Link>
            </>
          )}
        </p>
        <Segmented options={VIEW_OPTIONS} current={view} href={(v) => href({ view: v })} label="Weergave" />
      </div>

      {/* Phones: the filters fold away behind one button. */}
      <details className="group -mt-2 sm:hidden">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1 text-xs text-muted [&::-webkit-details-marker]:hidden">
          Filters{filterCount > 0 && <span className="font-medium text-accent">({filterCount})</span>}
          {sort === "added" && <span>· laatst toegevoegd</span>}
          <span aria-hidden className="transition group-open:rotate-180">▾</span>
        </summary>
        <div className="mt-3 flex flex-col gap-2 text-sm">{filters}</div>
      </details>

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
      ) : view === "list" ? (
        <ShelfList albums={shelf} groupBySeries={sort !== "added"} />
      ) : (
        <ShelfGrid albums={shelf} />
      )}
    </div>
  );
}

function ShelfGrid({ albums }: { albums: ShelfAlbum[] }) {
  return (
    // Always two on a phone (even a narrow one); from there as many as fit with cards of at least 10rem,
    // so 3, 4, 5 and 6 columns follow without cards ever getting smaller on a wider screen.
    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]">
      {albums.map((album) => (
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
              <ReadBadge status={album.readStatus} className="absolute bottom-2 left-2" />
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
  );
}

/**
 * One line per album, about ten on a phone screen: the view for "do I have this one?".
 * Sorted by series, it gets a heading per series so the numbers stand on their own.
 */
function ShelfList({ albums, groupBySeries }: { albums: ShelfAlbum[]; groupBySeries: boolean }) {
  const groups: { title: string; albums: ShelfAlbum[] }[] = [];
  for (const album of albums) {
    const last = groups.at(-1);
    if (groupBySeries && last?.title === album.seriesTitle) last.albums.push(album);
    else groups.push({ title: groupBySeries ? album.seriesTitle : "", albums: [album] });
  }

  return (
    // A list line wider than this puts number and status too far apart to read across.
    <div className="flex max-w-3xl flex-col gap-5">
      {groups.map((group, i) => (
        <section key={`${group.title}-${i}`}>
          {group.title && (
            <h2 className="mb-1 text-xs font-medium uppercase tracking-widest text-muted">
              <Link href={`/series/${group.albums[0].seriesSlug}`} className="hover:text-accent hover:underline">
                {group.title}
              </Link>
            </h2>
          )}
          <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-card">
            {group.albums.map((album) => (
              <li key={album.id}>
                <AlbumRow album={album} showSeries={!groupBySeries} />
              </li>
            ))}
          </ul>
        </section>
      ))}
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
      <span className="mr-1 w-16 shrink-0 text-xs uppercase tracking-wider text-muted sm:w-auto">{label}</span>
      <div className="-mr-4 flex gap-1.5 overflow-x-auto pr-4 sm:mr-0 sm:pr-0">
        {options.map(([value, text]) => (
          <Link
            key={text}
            href={href(value)}
            aria-current={value === current ? "true" : undefined}
            className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs transition ${
              value === current ? "border-accent bg-accent text-white" : "border-line bg-card text-muted hover:text-ink"
            }`}
          >
            {text}
          </Link>
        ))}
      </div>
    </div>
  );
}

function Segmented<T extends string>({
  options,
  current,
  href,
  label,
}: {
  options: [T, string][];
  current: T;
  href: (value: T) => string;
  label: string;
}) {
  return (
    <nav aria-label={label} className="inline-flex shrink-0 overflow-hidden rounded-md border border-line text-xs">
      {options.map(([value, text]) => (
        <Link
          key={value}
          href={href(value)}
          aria-current={value === current ? "true" : undefined}
          className={`px-2.5 py-1 ${value === current ? "bg-accent text-white" : "bg-card text-muted hover:text-ink"}`}
        >
          {text}
        </Link>
      ))}
    </nav>
  );
}
