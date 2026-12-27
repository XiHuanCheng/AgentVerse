FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 SKIP_POSTINSTALL_BUILD=1
COPY package*.json .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/tui/package.json apps/tui/
COPY packages/agent-runtime/package.json packages/agent-runtime/
COPY packages/artifacts/package.json packages/artifacts/
COPY packages/contracts/package.json packages/contracts/
COPY packages/data-gateway/package.json packages/data-gateway/
COPY packages/files/package.json packages/files/
COPY packages/knowledge/package.json packages/knowledge/
COPY packages/metadata/package.json packages/metadata/
COPY packages/providers/package.json packages/providers/
COPY packages/skills/package.json packages/skills/
# A private registry can be supplied with --secret id=npmrc,src=... without
# copying credentials into an image layer. Keep external native drivers opt-in.
RUN --mount=type=cache,id=agentverse-npm,target=/root/.npm \
    --mount=type=secret,id=npmrc,target=/root/.npmrc \
    npm ci --ignore-scripts --no-audit --no-fund --fetch-retries=3 --maxsockets=6 \
    && node -e "require('argon2'); require('@libsql/client').createClient({url:':memory:'}).close()" \
    && find node_modules -name '*.map' -type f -delete

FROM dependencies AS shared
COPY tsconfig*.json ./
COPY packages packages
COPY apps/api apps/api
COPY apps/web/src/features/datalab/operations/tiktok-data.ts apps/web/src/features/datalab/operations/
COPY scripts scripts
RUN npm run build && SKIP_DTC_GROWTH_REGISTER=1 node scripts/seed-dtc-growth-demo.mjs \
    && node scripts/seed-tiktok-datalab.mjs

FROM shared AS api
RUN mkdir -p /data && chown node:node /data
USER node
ENV NODE_ENV=production API_HOST=0.0.0.0 STORAGE_ROOT_DIR=/data
EXPOSE 8787
CMD ["node", "apps/api/dist/index.js"]

FROM shared AS web
COPY apps/web apps/web
# Limit parallel work and the V8 heap on memory-constrained Docker builders.
ARG WEB_BUILD_HEAP_MB=1056
RUN AV_LOW_MEMORY_BUILD=1 RAYON_NUM_THREADS=1 NODE_OPTIONS="--max-old-space-size=${WEB_BUILD_HEAP_MB}" \
    node node_modules/next/dist/bin/next build apps/web && chown -R node:node apps/web/.next
USER node
ENV NODE_ENV=production
EXPOSE 3000
CMD ["npm", "run", "start:web"]
