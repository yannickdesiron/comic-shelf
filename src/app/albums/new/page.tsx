import { getDb } from "@/db/client";
import { formSuggestions } from "@/lib/suggestions";

import { createAlbumAction } from "../actions";
import { AlbumForm } from "../album-form";

export const metadata = { title: "Album toevoegen · Comic Shelf" };

/** `?reeks=…&nummer=…&bezit=no` prefills the form, e.g. from a gap on a series page. */
export default async function NewAlbumPage({ searchParams }: PageProps<"/albums/new">) {
  const params = await searchParams;
  const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
  const prefill: Record<string, string> = {};
  if (str(params.reeks)) prefill.seriesTitle = str(params.reeks);
  if (/^\d+$/.test(str(params.nummer))) prefill.number = str(params.nummer);
  if (str(params.bezit) === "no") prefill.owned = "no";

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Album toevoegen</h1>
        <p className="text-sm text-muted">Bestaat de reeks al, dan wordt het album eraan gekoppeld.</p>
      </div>
      <AlbumForm action={createAlbumAction} prefill={prefill} suggestions={formSuggestions(getDb())} submitLabel="Album opslaan" />
    </div>
  );
}
