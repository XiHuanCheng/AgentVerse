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
# Keep native database drivers that require external client libraries opt-in.
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit --no-fund --fetch-retries=3 --maxsockets=12 \
    && node -e "require('argon2'); require('@libsql/client').createClient({url:':memory:'}).close()" \
    && find node_modules -name '*.map' -type f -delete

FROM dependencies AS shared
COPY tsconfig*.json ./
COPY packages packages
COPY apps/api apps/api
COPY scripts scripts
RUN npm run build && SKIP_DTC_GROWTH_REGISTER=1 node scripts/seed-dtc-growth-demo.mjs

FROM shared AS api
RUN mkdir -p /data && chown node:node /data
USER node
ENV NODE_ENV=production API_HOST=0.0.0.0 STORAGE_ROOT_DIR=/data
EXPOSE 8787
CMD ["node", "apps/api/dist/index.js"]

FROM shared AS web
COPY apps/web apps/web
RUN npm run build:web && chown -R node:node apps/web/.next
USER node
ENV NODE_ENV=production
EXPOSE 3000
CMD ["npm", "run", "start:web"]
