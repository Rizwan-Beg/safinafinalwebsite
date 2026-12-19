FROM node:20-alpine AS builder
WORKDIR /app

RUN apk add --no-cache libc6-compat python3 make g++

COPY package.json package-lock.json* turbo.json ./
COPY apps/backend/package.json ./apps/backend/
COPY apps/backend/patch-dashboard.js apps/backend/patch-product-create.js apps/backend/patch-product-price-column.js apps/backend/patch-new-tab-behavior.js apps/backend/patch-admin-home.js ./apps/backend/

RUN npm ci

COPY apps/backend ./apps/backend

WORKDIR /app/apps/backend
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app/apps/backend
ENV NODE_ENV=production

RUN apk add --no-cache libc6-compat curl && \
    addgroup -S medusa && adduser -S medusa -G medusa

COPY --from=builder --chown=medusa:medusa /app/node_modules /app/node_modules
COPY --from=builder --chown=medusa:medusa /app/package.json /app/package.json
COPY --from=builder --chown=medusa:medusa /app/apps/backend /app/apps/backend

USER medusa

EXPOSE 9000
ENV PORT=9000

HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD curl -f http://localhost:9000/health || exit 1

CMD ["sh", "-c", "npx medusa db:migrate && npx medusa start -p 9000"]
