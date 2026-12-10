import Link from "next/link";
import { notFound } from "next/navigation";

import { Cover } from "@/components/cover";
import { ReadStatusControl } from "@/components/read-status";
import { getDb } from "@/db/client";
import { getAlbum } from "@/lib/albums";
import { albumLabel, cardTitle } from "@/lib/display";

import { deleteAlbumAction } from "../actions";
import { DeleteButton } from "./delete-button";
import { OwnedButton } from "./owned-button";

const LABELS = {
  language: { nl: "Nederlands", fr: "Frans", en: "Engels" },
  format: { softcover: "Softcover", hardcover: "Hardcover", digital: "Digitaal" },
  kind: { physical: "Fysiek", digital: "Digitaal" },
} as const;

export async function generateMetadata({ params }: PageProps<"/albums/[slug]">) {
  const { slug } = await params;
  const detail = getAlbum(getDb(), slug);
  return { title: detail ? `${albumLabel({ ...detail.album, seriesTitle: detail.series.title })} · Comic Shelf` : "Comic Shelf" };
}

export default async function AlbumPage({ params }: PageProps<"/albums/[slug]">) {
  const { slug } = await params;
  const detail = getAlbum(getDb(), slug);
  if (!detail) notFound();

  const { album, series, edition, copy, writers, artists, genres } = detail;
  const label = albumLabel({ ...album, seriesTitle: series.title });
  const deleteThis = deleteAlbumAction.bind(null, slug);

  return (
    // Phones: a small cover beside the title, details below both. Wider: the cover runs down the left.
    <article className="mx-auto grid w-full max-w-4xl grid-cols-[5.5rem_1fr] gap-x-4 gap-y-6 [grid-template-areas:'cover_header'_'rest_rest'] sm:grid-cols-[240px_1fr] sm:gap-x-8 sm:[grid-template-areas:'cover_header'_'cover_rest']">
      <div className="[grid-area:cover]">
        <Cover
          coverFile={edition.coverFile}
          title={cardTitle(album)}
          seriesTitle={series.title}
          number={album.number}
          wanted={!copy}
          compact
        />
      </div>

      <header className="self-center [grid-area:header] sm:self-start">
          <p className="text-sm text-muted">
            <Link href={`/?q=${encodeURIComponent(series.title)}`} className="hover:underline">
              {series.title}
            </Link>
            {album.number !== null && <> · nummer {album.number}</>}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{label}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <ReadStatusControl slug={slug} status={album.readStatus} />
            {!copy && (
              <span className="rounded-full border border-accent px-2.5 py-0.5 text-xs font-medium text-accent">Gezocht</span>
            )}
          </div>
      </header>

      <div className="flex flex-col gap-6 [grid-area:rest]">
        <section>
          <h2 className="mb-2 text-xs font-medium uppercase tracking-widest text-muted">Makers</h2>
          <Facts
            rows={[
              ["Auteurs", writers.join(", ")],
              ["Tekenaars", artists.join(", ")],
              ["Genres", genres.join(", ")],
            ]}
          />
        </section>

        <section>
          <h2 className="mb-2 text-xs font-medium uppercase tracking-widest text-muted">Editie</h2>
          <Facts
            rows={[
              ["Uitgever", edition.publisher],
              ["Jaar", edition.year],
              ["ISBN", edition.isbn],
              ["Taal", LABELS.language[edition.language]],
              ["Uitvoering", LABELS.format[edition.format]],
              ["Collectie", edition.collection && [edition.collection, edition.collectionNumber].filter((v) => v !== null).join(" ")],
            ]}
          />
        </section>

        <section>
          <h2 className="mb-2 text-xs font-medium uppercase tracking-widest text-muted">Mijn exemplaar</h2>
          {copy ? (
            <Facts
              rows={[
                ["Soort", LABELS.kind[copy.kind]],
                ["Locatie", copy.location],
                ["Notities", copy.notes],
              ]}
            />
          ) : (
            <p className="text-sm text-muted">Je hebt dit album nog niet.</p>
          )}
          <div className="mt-3">
            <OwnedButton slug={slug} owned={Boolean(copy)} />
          </div>
        </section>

        <footer className="flex items-center gap-3 border-t border-line pt-4">
          <Link
            href={`/albums/${slug}/edit`}
            className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:opacity-90"
          >
            Bewerken
          </Link>
          <DeleteButton title={label} onDelete={deleteThis} />
          <Link href="/" className="ml-auto text-sm text-muted hover:underline">
            Terug naar de plank
          </Link>
        </footer>
      </div>
    </article>
  );
}

function Facts({ rows }: { rows: [string, string | number | null | undefined][] }) {
  const filled = rows.filter(([, value]) => value !== null && value !== undefined && value !== "");
  if (filled.length === 0) return <p className="text-sm text-muted">Nog niets ingevuld.</p>;
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-sm">
      {filled.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted">{label}</dt>
          <dd className="break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
