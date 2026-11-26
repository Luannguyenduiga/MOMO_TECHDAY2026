# Backend NestJS. Build context là thư mục server/ (docker-compose: build: ./server).
# Dùng bản slim thay vì alpine: Prisma cần openssl, bcrypt là module native (glibc ổn định hơn musl).

# ---------- build ----------
FROM node:22-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/* \
    && npm i -g pnpm@12.8.1
WORKDIR /app

# Cài thư viện trước để Docker cache lớp này khi chỉ sửa code.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY prisma ./prisma
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN pnpm prisma generate \
    && pnpm build \
    && pnpm prune --prod

# run 
FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production

COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --chown=node:node package.json docker-entrypoint.sh ./

USER node
EXPOSE 3001
ENTRYPOINT ["sh", "docker-entrypoint.sh"]
