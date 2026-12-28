# syntax=docker/dockerfile:1

# Rapport's browser build (pnpm build), served at the root of rapport.<domain> by Caddy.
# CI pushes this image to ghcr.io; the services' Compose stack runs it behind its own Caddy, on
# the app's own host. Build from the repository root:
#   docker build -f apps/rapport/docker/web/Dockerfile .

FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS build
# Node 25 and later ship without Corepack: install the pnpm that package.json names.
RUN --mount=type=bind,source=package.json,target=/tmp/package.json \
  npm install --global "$(node -p "require('/tmp/package.json').packageManager")" \
  && rm -rf /root/.npm
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
# Every workspace package Rapport depends on, dev tools included, needs its manifest here.
COPY packages/tsconfig packages/tsconfig
COPY packages/eslint-config/package.json packages/eslint-config/
COPY packages/contracts/package.json packages/contracts/
COPY packages/editor/package.json packages/editor/
COPY packages/diagrams/package.json packages/diagrams/
COPY packages/assistant/package.json packages/assistant/
COPY packages/argdown/package.json packages/argdown/
COPY packages/passages/package.json packages/passages/
COPY packages/i18n/package.json packages/i18n/
COPY packages/words/package.json packages/words/
COPY packages/search/package.json packages/search/
COPY packages/updates/package.json packages/updates/
COPY packages/settings/package.json packages/settings/
COPY packages/menu/package.json packages/menu/
COPY packages/features/package.json packages/features/
COPY packages/writing/package.json packages/writing/
COPY packages/illustrations/package.json packages/illustrations/
COPY packages/account-menu/package.json packages/account-menu/
COPY packages/monitoring/package.json packages/monitoring/
COPY packages/collab/package.json packages/collab/
COPY packages/mobile/package.json packages/mobile/
COPY apps/rapport/package.json apps/rapport/
RUN pnpm install --frozen-lockfile --ignore-scripts --filter @scholarkit/rapport...
COPY packages/contracts packages/contracts
COPY packages/editor packages/editor
COPY packages/diagrams packages/diagrams
COPY packages/assistant packages/assistant
COPY packages/argdown packages/argdown
COPY packages/passages packages/passages
COPY packages/i18n packages/i18n
COPY packages/words packages/words
COPY packages/search packages/search
COPY packages/updates packages/updates
COPY packages/settings packages/settings
COPY packages/menu packages/menu
COPY packages/features packages/features
COPY packages/writing packages/writing
COPY packages/illustrations packages/illustrations
COPY packages/account-menu packages/account-menu
COPY packages/monitoring packages/monitoring
COPY packages/collab packages/collab
COPY packages/mobile packages/mobile
COPY apps/rapport apps/rapport
# The editor imports @scholarkit/words, @scholarkit/search, @scholarkit/argdown and
# @scholarkit/passages from their build output (dist/).
RUN pnpm --filter @scholarkit/words --filter @scholarkit/search --filter @scholarkit/argdown --filter @scholarkit/passages build
# Error reports (src/lib/monitoring.ts); without it the build sends none.
ARG VITE_SENTRY_DSN=""
ENV VITE_SENTRY_DSN=$VITE_SENTRY_DSN
# Source maps go to Sentry when the build gets the sentry_auth_token secret, and stay out of
# the image either way.
ARG SENTRY_ORG=""
ARG SENTRY_PROJECT=""
# The account's types come from contracts, which builds to dist/ first.
RUN pnpm --filter @scholarkit/contracts build
RUN --mount=type=secret,id=sentry_auth_token,env=SENTRY_AUTH_TOKEN \
    pnpm --filter @scholarkit/rapport build:web

FROM caddy:2-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0
COPY apps/rapport/docker/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/rapport/dist-web /srv
EXPOSE 80
