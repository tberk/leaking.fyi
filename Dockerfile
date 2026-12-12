# syntax=docker/dockerfile:1

FROM node:24-alpine AS build
WORKDIR /app
RUN corepack enable

# Dependencies first, so a change to the source reuses this layer. Scripts run
# later: `nuxt prepare` needs the source.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
  pnpm install --frozen-lockfile --ignore-scripts

COPY . .
RUN pnpm build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production \
  PORT=3000

# The SQLite database lives here, on a persistent volume.
RUN mkdir -p /app/data && chown node:node /app/data
COPY --from=build --chown=node:node /app/.output ./.output

USER node
EXPOSE 3000

# 127.0.0.1, not localhost: `localhost` is `::1` in this image, and Coolify sets
# HOST=0.0.0.0, which listens on IPv4 only. `/healthz` is in `ignorePaths`, so
# an IP address that is no port and no apex still gets an answer.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --start-interval=2s \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/healthz || exit 1

CMD ["node", ".output/server/index.mjs"]
