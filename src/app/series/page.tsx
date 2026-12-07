import Link from "next/link";
import { connection } from "next/server";

import { getDb } from "@/db/client";
import { listSeries } from "@/lib/series";

export const metadata = { title: "Reeksen · Comic Shelf" };

export default async function SeriesIndexPage() {
  // better-sqlite3 answers synchronously, so without this the list would be frozen at build time.
  await connection();
  const all = listSeries(getDb());

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Reeksen</h1>
        <p className="text-sm text-muted">
          {all.length} {all.length === 1 ? "reeks" : "reeksen"}. Open een reeks om te zien welke nummers je mist.
        </p>
      </div>

      {all.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line p-12 text-center text-sm text-muted">Nog geen reeksen.</div>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-card">
          {all.map((s) => {
            // The highest number tells how long the series is, as far as you know it.
            const total = Math.max(s.highestNumber ?? 0, s.owned + s.wanted);
            return (
              <li key={s.slug}>
                <Link href={`/series/${s.slug}`} className="flex items-center gap-3 px-3 py-2.5 hover:bg-paper">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{s.title}</span>
                    <span className="block text-xs text-muted">
                      {s.owned} in bezit
                      {s.wanted > 0 && ` · ${s.wanted} gezocht`}
                      {s.gaps > 0 && ` · ${s.gaps} niet in de app`}
                    </span>
                  </span>
                  <Progress owned={s.owned} total={total} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Progress({ owned, total }: { owned: number; total: number }) {
  const pct = total > 0 ? Math.round((owned / total) * 100) : 0;
  return (
    <span className="flex w-24 shrink-0 flex-col items-end gap-1">
      <span className="font-mono text-xs text-muted">
        {owned}/{total}
      </span>
      <span aria-hidden className="h-1.5 w-full overflow-hidden rounded-full bg-line">
        <span className="block h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
      </span>
    </span>
  );
}
