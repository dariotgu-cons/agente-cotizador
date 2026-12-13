# Un solo servicio (DEC-03): el servidor Fastify entrega la web compilada, la API y /ws.
FROM node:26-slim
RUN npm install -g pnpm@12.29.0
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build
# Después de instalar: el build necesita las devDependencies (Vite).
ENV NODE_ENV=production
# El usuario node no puede escribir en /app; las métricas de voz van a disco temporal.
ENV VOICE_METRICS_FILE=/tmp/metricas.jsonl
USER node
WORKDIR /app/apps/server
# Igual que el script `start`, sin pnpm de por medio.
CMD ["node", "--import", "tsx", "src/index.ts"]
