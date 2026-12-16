#!/usr/bin/env sh
# Build de Vercel (ver vercel.json y docs/DESPLIEGUE.md).
# En producción aplica las migraciones y el seed idempotente (roles, permisos, plantillas,
# administrador inicial si no existe y, solo en una base vacía, los tours iniciales).
# Las vistas previas NO tocan la base de datos de producción.
set -eu
npm run build -w @entours/shared
if [ "${VERCEL_ENV:-}" = "production" ]; then
  : "${DATABASE_URL_UNPOOLED:?Define DATABASE_URL_UNPOOLED (conexión directa de Neon, sin pooler)}"
  (cd apps/api && DATABASE_URL="$DATABASE_URL_UNPOOLED" npx prisma migrate deploy)
  (cd apps/api && DATABASE_URL="$DATABASE_URL_UNPOOLED" npx tsx prisma/seed.ts)
fi
npm run build -w @entours/api
npm run build -w @entours/web
