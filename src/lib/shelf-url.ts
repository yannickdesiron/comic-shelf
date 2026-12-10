import { READ_STATUSES, type ReadStatus, type ShelfSort } from "./albums";

export type ShelfView = "grid" | "list";

/** Everything the shelf URL can say. Only non-default parts are present. */
export type ShelfState = {
  q: string;
  owned?: "yes" | "no";
  readStatus?: ReadStatus;
  sort?: ShelfSort;
  view: ShelfView;
};

type Params = Record<string, string | string[] | undefined>;

/** Reads the shelf's Dutch URL parameters; anything unknown falls back to the default. */
export function parseShelfParams(params: Params): ShelfState {
  const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
  const state: ShelfState = { q: str(params.q), view: str(params.weergave) === "lijst" ? "list" : "grid" };
  const bezit = str(params.bezit);
  if (bezit === "yes" || bezit === "no") state.owned = bezit;
  const gelezen = str(params.gelezen);
  if ((READ_STATUSES as readonly string[]).includes(gelezen)) state.readStatus = gelezen as ReadStatus;
  if (str(params.volgorde) === "toegevoegd") state.sort = "added";
  return state;
}

/** The shelf URL for `state` with `patch` applied. */
export function shelfHref(state: ShelfState, patch: Partial<ShelfState>): string {
  const s = { ...state, ...patch };
  const p = new URLSearchParams();
  if (s.q) p.set("q", s.q);
  if (s.owned) p.set("bezit", s.owned);
  if (s.readStatus) p.set("gelezen", s.readStatus);
  if (s.sort === "added") p.set("volgorde", "toegevoegd");
  if (s.view === "list") p.set("weergave", "lijst");
  const qs = p.toString();
  return qs ? `/?${qs}` : "/";
}

/** How many filters behind the "Filters" button are switched on. */
export function activeFilterCount(state: ShelfState): number {
  return (state.owned ? 1 : 0) + (state.readStatus ? 1 : 0);
}
