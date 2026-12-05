# Bridge on Railway (or Fly): one instance, a volume at /data (dev/docs/07 § Hosting, D18).
# Node 22, because better-sqlite3 13 needs Node >= 22. python3/make/g++ let npm build
# better-sqlite3 from source; npm runs its node-gyp step on install.
FROM node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
# The volume isn't mounted during the build, so nothing here may touch /data.
RUN npm run build

ENV NODE_ENV=production \
    DATA_DIR=/data \
    CACHE_PATH=/data/bridge.db
# Railway sets PORT; the start script binds it (next start -p ${PORT:-3000}).
EXPOSE 3000
CMD ["npm", "start"]
