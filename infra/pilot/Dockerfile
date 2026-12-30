FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/api apps/api
RUN npm ci --workspace @nadm/api --include-workspace-root=false --no-audit --no-fund \
 && npm run db:generate -w @nadm/api \
 && npm run build -w @nadm/api \
 && mkdir -p /app/apps/api/var/media \
 && chown -R node:node /app/apps/api/var
USER node
WORKDIR /app/apps/api
EXPOSE 3333
CMD ["node","dist/main.js"]
