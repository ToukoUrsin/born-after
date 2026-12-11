# Born-After: Bun server + built frontend + the MCA register (read-only SQLite).
# Build context needs data/mca_slim.db.zst as a real file (gitignored). If data/ is a symlink,
# replace it with a copy before building: Docker does not follow symlinks out of the context.

# 1. Frontend
FROM oven/bun:1.4.4 AS web
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY tsconfig*.json vite.config.ts components.json index.html ./
COPY public ./public
COPY shared ./shared
COPY src ./src
COPY server ./server
COPY server.ts ./
RUN bun run build

# 2. Register: decompress at build time
FROM debian:bookworm-slim AS db
RUN apt-get update && apt-get install -y --no-install-recommends zstd && rm -rf /var/lib/apt/lists/*
COPY data/mca_slim.db.zst /tmp/mca.db.zst
RUN mkdir -p /out && zstd -d /tmp/mca.db.zst -o /out/mca.db && rm /tmp/mca.db.zst

# 3. Runtime: the server uses only Bun built-ins, no node_modules
FROM oven/bun:1.4.4-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080 MCA_DB=/app/data/mca.db
COPY --from=db /out/mca.db /app/data/mca.db
COPY --from=web /app/dist ./dist
COPY shared ./shared
COPY server ./server
COPY server.ts ./
COPY data-cache ./data-cache
EXPOSE 8080
CMD ["bun", "server.ts"]
