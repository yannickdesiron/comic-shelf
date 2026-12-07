import { isNotNull, sql } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";

import type { Db } from "@/db/client";
import { editions, people, series } from "@/db/schema";

export type FormSuggestions = {
  series: string[];
  publishers: string[];
  people: string[];
  collections: string[];
};

/**
 * What is already in the app, for the add/edit form to suggest while typing,
 * so "Le Lombard" is picked again instead of typed as "Lombard".
 */
export function formSuggestions(db: Db): FormSuggestions {
  const distinct = (column: SQLiteColumn, table: Parameters<ReturnType<Db["selectDistinct"]>["from"]>[0]) =>
    db
      .selectDistinct({ value: sql<string>`${column}` })
      .from(table)
      .where(isNotNull(column))
      .orderBy(sql`unaccent(${column})`)
      .all()
      .map((r) => r.value)
      .filter((v) => v.trim() !== "");

  return {
    series: distinct(series.title, series),
    publishers: distinct(editions.publisher, editions),
    people: distinct(people.name, people),
    collections: distinct(editions.collection, editions),
  };
}
