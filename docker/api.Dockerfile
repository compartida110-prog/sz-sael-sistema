# Imagen de la API (Node 22, sin dependencias de desarrollo, usuario sin privilegios).
# Se construye desde la RAIZ del proyecto (necesita docs/migraciones, que la API lee al arrancar):
#   docker compose build api
FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app/backend

# Primero solo los archivos de dependencias: la capa se reutiliza mientras no cambien
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY backend/src ./src
COPY backend/scripts ./scripts
# La API compara estas migraciones con las aplicadas (aviso al arrancar) y `npm run migrar` las aplica
COPY docs/migraciones /app/docs/migraciones

# Carpeta de los archivos subidos (UPLOADS_DIR): vive en un volumen y solo la lee el usuario sin privilegios
RUN mkdir -p /app/archivos && chown node:node /app/archivos

USER node
EXPOSE 4000

# El mismo /api/salud que usa el monitoreo: responde 200 solo si la base de datos contesta
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/api/salud').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
