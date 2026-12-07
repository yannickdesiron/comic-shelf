# Comic Shelf

A small, self-hosted app for cataloguing a personal comic collection, with a
soft spot for Belgian and Dutch albums: Suske en Wiske, Blake en Mortimer,
Jommeke, Kiekeboe.

It is deliberately small. One SQLite file, no accounts, no external services.
You can clone it and have it running in under a minute.

## What it does today

- Add an album with series, number, title, publisher, year, ISBN and a cover image; the title may stay empty
  when the album is known by its number ("De Blauwbloezen 32")
- Record writers, artists and genres per album, and the publisher's numbered collection an edition belongs to
  ("Collectie 500", number 18)
- Browse your shelf, cover-first
- Search across series, title, writers, artists, publisher and ISBN, ignoring case and accents,
  so "leonard" finds Léonard and an ISBN matches with or without its hyphens
- Open an album, edit every field, replace the cover, or delete it
- The add and edit form suggests series, publishers, writers, artists and collections already in the app, so a series is not created twice under another spelling
- Mark albums as owned or wanted, and track read status per story; toggle both without opening the edit form
- Filter the shelf on ownership and read status, combined with the search
- Shelf sorted like a bookcase (series, then number), or most recently added first
- Switch the shelf between cover cards and a compact list, one line per album, grouped by series; on a phone the filters fold behind one button
- A page per series with every number in order, the gaps in the numbering, and a short "you still need" line ("2–4, 6–10"); a gap becomes a wanted album in one tap
- Import many albums at once from Excel or CSV, or by pasting rows from a spreadsheet, with a validation preview before anything is saved

See the [roadmap](#roadmap) for what comes next.

## Stack

| Layer     | Choice                                  | Why                                                     |
| --------- | --------------------------------------- | ------------------------------------------------------- |
| Framework | Next.js 16 (App Router, Server Actions) | One codebase for UI and mutations, no separate API      |
| Database  | SQLite via better-sqlite3 + Drizzle ORM | Zero setup, a single file to back up, typed queries     |
| Styling   | Tailwind CSS 4                          | Fast to iterate, dark mode for free                     |
| Tests     | Vitest                                  | Domain logic runs against an in-memory SQLite database  |
| Import    | SheetJS (xlsx)                          | Reads .xlsx and .csv server-side, no client bundle cost |

## Running it

Requirements: Node.js 22 or newer.

```bash
git clone https://github.com/yannickdesiron/comic-shelf.git
cd comic-shelf
npm install
npm run dev
```

Open http://localhost:3000. The database is created on first start at
`data/comic-shelf.db` and migrations are applied automatically. Uploaded
covers land in `data/covers/`. Both are ignored by git.

Copy `.env.example` to `.env` if you want to change those paths.

## No accounts

Comic Shelf has no logins. Anyone who can reach it can add, change and
delete albums; the server actions check nothing, because there is nothing to
check. That is a deliberate fit for a single collector on a home network.
Keep it there: do not forward its port in your router. To use it away from
home, put it behind [Tailscale](https://tailscale.com) as described in
[docs/server.md](docs/server.md), or behind a reverse proxy with basic
authentication.

## Running on a home server

`docker compose up -d --build` runs the app in Docker, listening only on the
server's Tailscale address, with the database and covers in `data/`. A tools
container runs the backup and the Obsidian import. See
[docs/server.md](docs/server.md) for the full setup, the daily backup and
updates.

## Backups

Your collection lives in two places: the SQLite database and the covers folder.

```bash
npm run db:backup
```

This writes a timestamped, self-contained copy of both into `backups/`, and
counts the rows afterwards so an empty backup fails loudly instead of quietly.

Do not back up by copying `data/comic-shelf.db` on its own. The database runs
in WAL mode, so recent writes sit in a `-wal` file beside it; on a fresh
database a copy of the `.db` file alone can contain no tables at all.

See [docs/backup.md](docs/backup.md) for restoring, running it on a schedule,
and why you should test a restore once before your collection gets large.

## Importing from Obsidian

If your collection lives in an Obsidian vault with one note per album (YAML
frontmatter with `reeks`, `nummer`, `titel`, `auteurs`, `tekenaars`, `genres`,
`uitgever`, `collectie`, `collectienummer`, `taal`, `bezit` and `gelezen`),
move it over once:

```bash
npm run import:obsidian -- "/path/to/vault/Strips"           # dry run, writes nothing
npm run db:backup                                            # before writing
npm run import:obsidian -- "/path/to/vault/Strips" --write   # import, all or nothing
```

The dry run reports how many albums would be added, which are already in the
app, notes it skips because they are not strips (no frontmatter, another
`type`), every note it cannot import, and every filled-in field it does not
carry over (such as `score`). `--write` refuses to run while there are errors.

How the fields land: `[[links]]` lose their brackets (`[[Genres/Humor]]`
becomes Humor); a title of exactly "Album <nummer>" counts as no title; every
note with `bezit: false` becomes a wanted album, whatever `wishlist` says.
An album already in the app (same series and number) is skipped, so running
it again adds nothing. After the import the app is the source: it does not
sync back to the vault.

## Development

```bash
npm run db:seed     # fill an empty database with 18 classic albums and generated covers
npm run db:backup   # verified backup of the database and covers into backups/
npm run import:obsidian -- <folder>  # move a collection over from Obsidian (dry run; add --write)
npm test            # unit tests (Vitest)
npm run lint        # ESLint
npm run typecheck   # Next.js route types + tsc
npm run db:generate # generate a migration after changing src/db/schema.ts
npm run db:studio   # browse the database in Drizzle Studio
```

All four checks run in CI on every push and pull request.

## Domain model

```
series  1 ─── n  albums  1 ─── n  editions  1 ─── n  copies
                   │
                   ├── n ─── n  people   (as writer or artist, in order)
                   └── n ─── n  genres
```

- A **series** is a comic series ("Suske en Wiske").
- An **album** is one story in that series, usually numbered.
- An **edition** is a specific printing: publisher, year, ISBN, cover, and the
  publisher's numbered collection it belongs to, if any.
- **People** are linked to an album as writer or artist; one person can be
  both. **Genres** are linked to the album too. Both belong to the story, not
  to a printing, so they hang on the album. A person or genre that no album
  refers to any more is removed.
- A **copy** is what you actually own: physical or digital, and where it lives.

An album without a copy is one you *want* but do not have. Read status
lives on the album, because you can have read a story without owning it.
Four core tables are enough to model reprints, wanted albums and duplicate
copies without getting in the way of adding your first album; people and
genres sit beside them.

## Project layout

```
src/
  app/                 routes, server actions, layout
    albums/            shared album form and server actions (create, update, delete)
    albums/new/        add an album
    albums/[slug]/     album detail page, with edit/ below it
    covers/[file]/     serves uploaded cover images
    import/            spreadsheet import: upload or paste, preview, confirm; template/ serves an .xlsx
  components/          shared UI
  db/                  Drizzle schema and SQLite client (runs migrations)
  lib/                 domain logic and helpers, with tests next to them
                       (albums.ts: create/read/update/delete, import.ts: parse/validate/import)
scripts/               seed, backup and Obsidian import scripts
drizzle/               generated SQL migrations
data/                  local database and covers (git-ignored)
docs/                  how the project is run: workflow, backups, server, conventions
```

## Roadmap

Work is tracked on the ClickUp board (Space: Comic Shelf, List: Development),
grouped under the v0.2 milestone. See [docs/workflow.md](docs/workflow.md) for
how a task becomes a branch, a pull request and a merge.

Shipped so far: adding albums, the shelf with search, the album detail page
with edit and delete, ownership and read status, and spreadsheet import.

Next up, roughly in order:

1. Filters: language, format, read status
2. ISBN lookup to prefill metadata
3. Barcode scanning on mobile
4. Dutch and English UI toggle
5. Custom lists

## License

MIT
