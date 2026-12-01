# Subify API — Express + better-sqlite3 (native module → Debian base + build
# tools in the build stage; the runtime stage just carries the compiled deps).
FROM node:24-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3002
COPY --from=build /app/node_modules ./node_modules
COPY . .
EXPOSE 3002
CMD ["node", "server.js"]
