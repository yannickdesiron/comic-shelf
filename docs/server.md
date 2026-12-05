# Running Comic Shelf on a home server

Docker on an always-on machine at home, reachable from your phone through
[Tailscale](https://tailscale.com), with a daily backup. Tested with the
Docker images built on x86 and arm64.

## Why Tailscale, and no open port

The app has no accounts. Anyone who can reach its port can add, change and
delete albums. That is fine on your own network and a problem the moment the
port is reachable from the internet. So the container listens only on the
server's Tailscale address (and, if you want, on the home network). Your
phone joins the same tailnet and reaches the app from anywhere, in a shop or
at a fair, without a password and without anything exposed to the internet.

**Never forward the port in your router.**

## First install

On the server, with Docker and Tailscale already running:

```bash
git clone https://github.com/yannickdesiron/comic-shelf.git
cd comic-shelf
cp .env.example .env
```

Edit `.env` and fill in the server part at the bottom:

- `TAILSCALE_IP`: the output of `tailscale ip -4`
- `UID_GID`: the output of `echo "$(id -u):$(id -g)"`, so the files in `data/`
  and `backups/` belong to you
- optionally `LISTEN_IP=0.0.0.0` to also reach the app on the home network
- optionally `PORT` (default 3013)

Then:

```bash
mkdir -p data backups
docker compose up -d --build
```

Open `http://<tailscale-name-of-the-server>:3013` on a device in your
tailnet. On a phone, add it to the home screen.

## Importing from Obsidian on the server

Copy the folder with the strip notes to the server, for example next to the
app as `vault/`, then dry-run and import with the tools container:

```bash
scp -r "$HOME/Second Brain/Strips" server:comic-shelf/vault   # run this on your Mac
docker compose run --rm -v "$PWD/vault:/vault:ro" tools npm run import:obsidian -- /vault
docker compose run --rm tools npm run db:backup
docker compose run --rm -v "$PWD/vault:/vault:ro" tools npm run import:obsidian -- /vault --write
```

The app keeps running during the import; refresh the page afterwards. See
"Importing from Obsidian" in the README for what the import does.

## Daily backup

The tools container runs the same verified backup as `npm run db:backup`
(see [backup.md](backup.md)), into `backups/` next to the app. Add it to your
crontab with `crontab -e`:

```cron
15 3 * * * cd $HOME/comic-shelf && docker compose run --rm tools npm run -s db:backup -- --keep 30 >> backups/backup.log 2>&1
```

That keeps the last 30 backups. Copy `backups/` to another machine or disk
now and then: a backup on the same disk does not survive that disk.

## Updating

```bash
cd comic-shelf
git pull
docker compose up -d --build
docker compose --profile tools build tools
```

Migrations run when the app starts. Your `data/` folder is never touched by
an update.

## What lives where

| Path | What |
|---|---|
| `data/comic-shelf.db` (+ `-wal`, `-shm`) | the collection |
| `data/covers/` | uploaded covers |
| `backups/` | dated backups, each a database and a covers folder |
| `.env` | addresses and user for Docker Compose; not read by the app itself |
