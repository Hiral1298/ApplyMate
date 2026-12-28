# ApplyMate backend (docs/deployment.md). Multi-stage: build with dev tools,
# run with production packages only, as the unprivileged "node" user.
FROM node:24-bookworm-slim AS build
WORKDIR /app
# openssl: Prisma's migration engine checks the OpenSSL version.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
# ffmpeg-static and Prisma download their Linux binaries in install scripts.
RUN npm ci
COPY . .
# generate reads prisma.config.ts, which needs a DATABASE_URL; it never connects,
# so a placeholder is enough at build time. The real one comes at run time.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npx prisma generate \
 && npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim AS run
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    PORT=3004 \
    RESUME_STORAGE_DIR=/data/resumes \
    VIDEO_STORAGE_DIR=/data/recordings
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json /app/package-lock.json /app/prisma.config.ts ./
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
# A named volume copies this folder's owner, so "node" can write to it.
RUN mkdir -p /data/resumes /data/recordings && chown -R node:node /data
USER node
EXPOSE 3004
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:3004/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# Apply pending migrations, then start. migrate deploy never resets data.
CMD ["sh", "-c", "npx prisma migrate deploy && exec node dist/main"]
