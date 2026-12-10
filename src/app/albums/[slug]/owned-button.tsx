"use client";

import { useTransition } from "react";

import { setOwnedAction } from "@/app/albums/actions";

/**
 * Owned → wanted removes the copy, with its location and notes, so it asks first
 * and says so. Wanted → owned is harmless and happens at once.
 */
export function OwnedButton({ slug, owned }: { slug: string; owned: boolean }) {
  const [pending, start] = useTransition();
  const toggle = () => {
    if (
      owned &&
      !window.confirm(
        "Je exemplaar verwijderen? Locatie en notities gaan verloren. Het album blijft in de app staan als gezocht.",
      )
    ) {
      return;
    }
    start(() => setOwnedAction(slug, !owned));
  };

  return (
    <button
      type="button"
      disabled={pending}
      onClick={toggle}
      className={
        owned
          ? "rounded-md border border-line px-3 py-1.5 text-sm text-muted hover:border-accent hover:text-accent disabled:opacity-50"
          : "rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
      }
    >
      {pending ? "Even wachten…" : owned ? "Exemplaar verwijderen" : "Ik heb dit album"}
    </button>
  );
}
