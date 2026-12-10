import Link from "next/link";
import { notFound } from "next/navigation";

import { AlbumRow } from "@/components/album-row";
import { getDb } from "@/db/client";
import { compressRanges, getSeries } from "@/lib/series";

export async function generateMetadata({ params }: PageProps<"/series/[slug]">) {
  const { slug } = await params;
  const detail = getSeries(getDb(), slug);
  return { title: detail ? `${detail.series.title} · Comic Shelf` : "Comic Shelf" };
}

export default async function SeriesPage({ params }: PageProps<"/series/[slug]">) {
  const { slug } = await params;
  const detail = getSeries(getDb(), slug);
  if (!detail) notFound();

  const { series, slots, owned, wanted, gaps, stillNeeded } = detail;
  const addHref = (number?: number) => {
    // A gap becomes a wanted album; the general button adds one you have.
    const p = new URLSearchParams({ reeks: series.title });
    if (number !== undefined) {
      p.set("nummer", String(number));
      p.set("bezit", "no");
    }
    return `/albums/new?${p}`;
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <header>
        <p className="text-sm text-muted">
          <Link href="/series" className="hover:underline">
            Reeksen
          </Link>
        </p>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{series.title}</h1>
        <p className="mt-1 text-sm text-muted">
          <span className="text-ink">{owned} in bezit</span>
          {wanted > 0 && ` · ${wanted} gezocht`}
          {gaps.length > 0 && ` · ${gaps.length} niet in de app`}
        </p>
      </header>

      {stillNeeded.length > 0 && (
        <section className="rounded-md border border-accent/40 bg-card p-3">
          <h2 className="text-xs font-medium uppercase tracking-widest text-muted">Je mist nog</h2>
          <p className="mt-1 font-mono text-lg text-accent">{compressRanges(stillNeeded)}</p>
        </section>
      )}

      <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-card">
        {slots.map((slot) =>
          slot.kind === "album" ? (
            <li key={`a${slot.album.id}`}>
              <AlbumRow album={slot.album} />
            </li>
          ) : (
            <li key={`g${slot.number}`} className="flex items-center gap-3 px-3 py-2 text-sm text-muted">
              <span className="w-8 shrink-0 text-right font-mono">{slot.number}</span>
              <span className="flex-1 italic">Niet in de app</span>
              <Link href={addHref(slot.number)} className="shrink-0 text-xs text-accent hover:underline">
                Als gezocht toevoegen
              </Link>
            </li>
          ),
        )}
      </ul>

      <div className="flex flex-wrap gap-3 text-sm">
        <Link href={addHref()} className="rounded-md border border-line px-3 py-1.5 hover:bg-card">
          Album aan deze reeks toevoegen
        </Link>
        <Link href={`/?q=${encodeURIComponent(series.title)}`} className="px-1 py-1.5 text-muted hover:underline">
          Als kaarten op de plank
        </Link>
      </div>
    </div>
  );
}
