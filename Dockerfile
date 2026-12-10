# Comic Shelf for a home server. Two targets:
#   runner  the app itself (default): Next.js standalone server, no dev tooling
#   tools   the full project, for one-off scripts: db:backup, import:obsidian
# better-sqlite3 compiles from source when no prebuilt binary matches, so the
# build stages get a compiler; the runner only receives the compiled module.

FROM node:22-bookworm-slim AS deps
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS tools
COPY . .
ENV DATABASE_PATH=/data/comic-shelf.db \
    COVERS_DIR=/data/covers \
    BACKUP_DIR=/backups

FROM tools AS builder
ENV NEXT_TELEMETRY_DISABLED=1
RUN mkdir -p public && npm run build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATABASE_PATH=/data/comic-shelf.db \
    COVERS_DIR=/data/covers
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public
COPY --from=builder /app/drizzle ./drizzle
USER node
EXPOSE 3000
CMD ["node", "server.js"]
