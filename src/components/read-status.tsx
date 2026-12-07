"use client";

import { useOptimistic, useTransition } from "react";

import { setReadStatusAction } from "@/app/albums/actions";
import type { ReadStatus } from "@/lib/albums";

export const READ_LABELS: Record<ReadStatus, string> = {
  unread: "Nog niet gelezen",
  reading: "Bezig",
  read: "Gelezen",
};

const ORDER: ReadStatus[] = ["unread", "reading", "read"];

type Props = { slug: string; status: ReadStatus };

/** Three explicit buttons for the detail page; updates optimistically. */
export function ReadStatusControl({ slug, status }: Props) {
  const [optimistic, setOptimistic] = useOptimistic(status);
  const [pending, start] = useTransition();

  const change = (next: ReadStatus) =>
    start(async () => {
      setOptimistic(next);
      await setReadStatusAction(slug, next);
    });

  return (
    <div role="group" aria-label="Leesstatus" className="inline-flex overflow-hidden rounded-md border border-line text-sm">
      {ORDER.map((s) => (
        <button
          key={s}
          type="button"
          onClick={() => change(s)}
          disabled={pending}
          aria-pressed={optimistic === s}
          className={`px-3 py-1.5 transition ${
            optimistic === s ? "bg-accent text-white" : "bg-card text-muted hover:text-ink"
          } disabled:opacity-60`}
        >
          {READ_LABELS[s]}
        </button>
      ))}
    </div>
  );
}
