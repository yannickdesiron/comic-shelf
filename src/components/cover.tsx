import { seriesHue } from "@/lib/display";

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
  // Owned placeholders get their series' own muted tint and a darker spine on the left,
  // so a shelf without covers still reads as different series. Wanted ones stay plain.
  const hue = seriesHue(seriesTitle);
  return (
    <div
      aria-hidden
      style={{ "--hue": hue } as React.CSSProperties}
      className={`relative flex aspect-[3/4] w-full flex-col justify-between overflow-hidden rounded-md ${compact ? "p-2 sm:p-3" : "p-3"} ${
        wanted
          ? "border-2 border-dashed border-muted/40 bg-paper"
          : "border border-line bg-[hsl(var(--hue)_38%_91%)] pl-4 shadow-sm dark:bg-[hsl(var(--hue)_18%_17%)]"
      }`}
    >
      {!wanted && (
        <span className="absolute inset-y-0 left-0 w-1.5 bg-[hsl(var(--hue)_40%_62%)] dark:bg-[hsl(var(--hue)_35%_40%)]" />
      )}
      <span className={`text-[10px] uppercase tracking-widest text-muted ${compact ? "max-sm:invisible" : ""}`}>
        {seriesTitle}
      </span>
      <span className={`font-display text-lg font-semibold uppercase leading-none tracking-tight ${compact ? "max-sm:hidden" : ""}`}>
        {title}
      </span>
      {number !== null && <span className="self-end font-display text-4xl font-bold leading-none text-accent">{number}</span>}
    </div>
  );
}
