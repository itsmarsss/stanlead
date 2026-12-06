# StanLead on Railway (or Fly): one instance, a volume at /data (dev/docs/07 § Hosting, D18).
# Node 22, because better-sqlite3 13 needs Node >= 22 (package.json engines says so too).

# ---- build: compilers for better-sqlite3's node-gyp step, then next build ----
FROM node:22-bookworm-slim AS build
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0
# pnpm at the exact version package.json's packageManager pins; onlyBuiltDependencies there
# lets better-sqlite3 (node-gyp) and esbuild run their install scripts.
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
# The volume isn't mounted during the build, so nothing here may touch /data.
RUN pnpm build

# ---- run: no compilers. node_modules keeps dev deps on purpose: tsx runs pnpm doctor,
# warm and cli in the Railway shell against the volume database. ----
FROM node:22-bookworm-slim AS run
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/data \
    CACHE_PATH=/data/bridge.db
COPY --from=build /app /app
# The pnpm the build stage used, cached under the node user's HOME, so `as-app pnpm doctor`
# in the Railway shell works offline.
COPY --from=build /root/.cache/node/corepack /home/node/.cache/node/corepack
# Next writes .next/cache at runtime; the app user owns that and nothing else in /app.
RUN corepack enable \
 && chown -R node:node /app/.next /home/node/.cache \
 && mkdir -p /data && chown node:node /data \
 && printf '%s\n' '#!/bin/sh' 'set -e' \
      '# Railway mounts the volume root-owned and starts the container as root. Fix ownership' \
      '# (also of files an earlier root deploy or a root shell wrote), then drop to the node user.' \
      'mkdir -p "$DATA_DIR"' \
      'if [ "$(id -u)" = 0 ]; then chown -R node:node "$DATA_DIR"; exec setpriv --reuid=node --regid=node --init-groups env HOME=/home/node "$@"; fi' \
      'exec "$@"' > /usr/local/bin/as-app \
 && chmod +x /usr/local/bin/as-app
EXPOSE 3000
# Railway uses railway.json's healthcheckPath; this one is for docker run and Fly.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# PORT comes from Railway; exec keeps next as PID 1's child-free target for SIGTERM.
CMD ["sh", "-c", "exec as-app node_modules/.bin/next start -p \"${PORT:-3000}\""]
