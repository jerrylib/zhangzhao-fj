FROM node:24-bookworm-slim AS manifests
WORKDIR /workspace
ENV CI=true NUXT_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@10.33.0 --no-audit --no-fund
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/admin/package.json apps/admin/

FROM manifests AS deps
RUN --mount=type=cache,id=zz-pnpm,target=/pnpm/store \
    pnpm install --store-dir=/pnpm/store --frozen-lockfile

FROM manifests AS api-deps
RUN --mount=type=cache,id=zz-pnpm,target=/pnpm/store \
    pnpm --filter @zhangzhao/api install --prod --frozen-lockfile --store-dir=/pnpm/store

FROM deps AS build-api
COPY apps/api/ apps/api/
RUN pnpm --filter @zhangzhao/api build

FROM deps AS build-web
COPY apps/web/ apps/web/
RUN pnpm --filter @zhangzhao/web build

FROM deps AS build-admin
COPY apps/admin/ apps/admin/
RUN pnpm --filter @zhangzhao/admin build

FROM node:24-bookworm-slim AS api
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3001
COPY --from=api-deps /workspace/node_modules ./node_modules
COPY --from=api-deps /workspace/apps/api/node_modules ./apps/api/node_modules
WORKDIR /app/apps/api
COPY --from=build-api /workspace/apps/api/dist ./dist
USER node
EXPOSE 3001
CMD ["node", "dist/main.js"]

FROM node:24-bookworm-slim AS web
WORKDIR /app
ENV NODE_ENV=production NITRO_HOST=0.0.0.0 NITRO_PORT=3000
COPY --from=build-web /workspace/apps/web/.output ./.output
USER node
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]

FROM nginx:stable-alpine AS admin
COPY infrastructure/nginx/admin.conf /etc/nginx/conf.d/default.conf
COPY --from=build-admin /workspace/apps/admin/dist/ /usr/share/nginx/html/
EXPOSE 5173
