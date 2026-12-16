#!/usr/bin/env sh
# Respaldo de la base de datos de EntoursRD (formato comprimido de pg_dump).
# Uso:  DATABASE_URL="postgresql://..." ./scripts/backup-db.sh [carpeta]   (por defecto ./backups)
# Conserva los últimos 14 respaldos. Programa con cron, p. ej. todos los días a las 3:00:
#   0 3 * * * cd /ruta/entoursrd && DATABASE_URL=... ./scripts/backup-db.sh /var/backups/entoursrd
# Restaurar:  pg_restore --clean --if-exists -d "$DATABASE_URL" archivo.dump
set -eu
: "${DATABASE_URL:?Define DATABASE_URL}"
DIR="${1:-./backups}"
mkdir -p "$DIR"
FILE="$DIR/entoursrd_$(date -u +%Y%m%dT%H%M%SZ).dump"
# pg_dump no acepta el parámetro ?schema= de Prisma
pg_dump --format=custom --no-owner --file="$FILE" "${DATABASE_URL%%\?*}"
echo "Respaldo creado: $FILE"
ls -1t "$DIR"/entoursrd_*.dump | tail -n +15 | xargs -r rm --
