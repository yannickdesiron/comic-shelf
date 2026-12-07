type Props = {
  coverFile: string | null;
  title: string;
  seriesTitle: string;
  number: number | null;
  /** A wanted album gets a dashed outline, and a faded image when it has a cover. */
  wanted?: boolean;
  /** Shown small on phones (detail page): the placeholder keeps only the number there. */
  compact?: boolean;
};

/** Cover image, or a typographic placeholder when none was uploaded. */
export function Cover({ coverFile, title, seriesTitle, number, wanted = false, compact = false }: Props) {
  if (coverFile) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- local files served by our own route
      <img
        src={`/covers/${encodeURIComponent(coverFile)}`}
        alt={`Cover van ${seriesTitle}${number !== null ? ` ${number}` : ""}: ${title}`}
        className={`aspect-[3/4] w-full rounded-md object-cover shadow-sm ${
          wanted ? "opacity-60 grayscale outline-2 outline-offset-2 outline-dashed outline-muted/60" : ""
        }`}
        loading="lazy"
      />
    );
  }
  return (
    <div
      aria-hidden
      className={`flex aspect-[3/4] w-full flex-col justify-between rounded-md ${compact ? "p-2 sm:p-3" : "p-3"} ${
        wanted ? "border-2 border-dashed border-muted/40 bg-paper" : "border border-line bg-card shadow-sm"
      }`}
    >
      <span className={`text-[10px] uppercase tracking-widest text-muted ${compact ? "max-sm:invisible" : ""}`}>
        {seriesTitle}
      </span>
      <span className={`text-sm font-semibold leading-tight ${compact ? "max-sm:hidden" : ""}`}>{title}</span>
      {number !== null && <span className="self-end font-mono text-2xl text-accent">{number}</span>}
    </div>
  );
}
