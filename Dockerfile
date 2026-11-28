# Многоступенчатая сборка: зависимости и код отдельно, в рантайм
# попадает только прод-часть.
FROM node:22-alpine AS deps

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM node:22-alpine AS runtime

WORKDIR /app

ENV NODE_ENV=production \
    PORT=8080 \
    NODE_OPTIONS=--max-old-space-size=256

# tsx нужен для запуска TypeScript без отдельной сборки.
COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json tsconfig.json ./
COPY src ./src

# Каталог для файла состояния: пользователь node должен в него писать.
RUN mkdir -p /app/data && chown -R node:node /app/data

# Непривилегированный пользователь: в alpine он уже есть.
USER node

EXPOSE 8080

# Проверка живости для Cloud Run.
HEALTHCHECK --interval=60s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "--import", "tsx", "src/core/server.ts"]