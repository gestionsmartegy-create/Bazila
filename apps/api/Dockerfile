# syntax=docker/dockerfile:1.7
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /repo

FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter @bazila/api... --prod=false

FROM deps AS build
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @bazila/shared build && pnpm --filter @bazila/api build \
 && pnpm --filter @bazila/api deploy --legacy --prod /out

FROM node:22-alpine AS runtime
ARG APP_VERSION=dev
ENV NODE_ENV=production APP_VERSION=$APP_VERSION
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
COPY --from=build /out /app
COPY --from=build /repo/apps/api/dist /app/dist
COPY --from=build /repo/apps/api/drizzle /app/drizzle
USER app
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:3001/v1/health || exit 1
CMD ["node", "dist/server.js"]
