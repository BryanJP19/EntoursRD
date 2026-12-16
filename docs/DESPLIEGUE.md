# Despliegue de EntoursRD

Esta guía lleva la plataforma (web, API y base de datos) a producción. Nada de aquí se ha
desplegado todavía: falta elegir el hosting de la API y la base de datos.

## 1. Piezas

| Pieza | Qué es | Dónde puede vivir |
| --- | --- | --- |
| Web (`apps/web`) | Archivos estáticos (React compilado) | Netlify (ya conectado al repositorio) u otro hosting estático |
| API (`apps/api`) | Servidor Node.js (Express) | Contenedor Docker (`apps/api/Dockerfile`) en un servicio de contenedores o en un VPS |
| Base de datos | PostgreSQL 16 | Servicio administrado con respaldos o el mismo VPS (`docker-compose.yml`) |
| Documentos | Archivos subidos en el panel (contratos, comprobantes) | Disco persistente montado en `/data/uploads` |

**Un solo dominio.** La sesión del panel usa una cookie `SameSite=Strict`, que el navegador no envía
entre dominios distintos. Por eso el navegador debe ver la web y la API bajo el mismo dominio:

* Opción recomendada: Netlify reenvía `/api/*` y `/sitemap.xml` a la API (bloque comentado en
  `apps/web/netlify.toml`). La web se compila sin `VITE_API_URL`.
* En un VPS: un proxy (Caddy o Nginx) sirve `apps/web/dist` y reenvía `/api` a `127.0.0.1:4000`.

## 2. Opción A: Netlify + API en contenedor + PostgreSQL administrado

1. **Base de datos.** Crea una base PostgreSQL 16 con respaldos automáticos. Copia su cadena de
   conexión (`postgresql://…`). Si el proveedor exige SSL, agrega `&sslmode=require`.
2. **API.** Crea un servicio a partir del repositorio con el Dockerfile `apps/api/Dockerfile` y el
   contexto en la raíz del repositorio. Agrega un disco persistente montado en `/data/uploads`
   (sin disco, los documentos subidos se pierden en cada despliegue). Define las variables de la
   sección 4. Ruta de salud: `/api/health` (responde 503 si la base de datos no contesta).
   Al arrancar, el contenedor aplica las migraciones pendientes (`prisma migrate deploy`).
3. **Datos iniciales (una sola vez).** Desde la consola del servicio:
   `npm run db:seed:prod` (crea roles, permisos, categorías, plantillas y el administrador).
   Con `SEED_DEMO_DATA=true` carga además los tours de enero de los flyers, marcados como
   "Datos iniciales" hasta confirmar capacidad, costos y políticas.
   El seed se puede repetir sin duplicar: después de cada actualización que agregue permisos o
   plantillas, vuelve a ejecutarlo.
4. **Web.** En Netlify: *Site configuration → Build & deploy* → **Package directory** = `apps/web`
   (Netlify leerá `apps/web/netlify.toml`). Descomenta allí los bloques de `/api/*` y
   `/sitemap.xml` con la dirección real de la API.
5. **Dominio.** Apunta `entoursrd.com` a Netlify y la API a un subdominio (p. ej.
   `api.entoursrd.com`). `PUBLIC_SITE_URL=https://entoursrd.com` y `CORS_ORIGINS=https://entoursrd.com`.
6. **Primera entrada.** Entra a `/admin` con el administrador, crea los usuarios del equipo con su
   rol y cambia la contraseña del administrador desde "Olvidé mi contraseña" cuando el correo esté
   conectado, o creando otro administrador y desactivando el inicial.

## 3. Opción B: un VPS con Docker

Requisitos: Docker y Docker Compose, un dominio apuntando al servidor.

```bash
git clone https://github.com/BryanJP19/EntoursRD.git && cd EntoursRD
cp apps/api/.env.example .env.production   # completa los valores (sección 4) y añade POSTGRES_PASSWORD
docker compose --env-file .env.production up -d --build
docker compose --env-file .env.production exec api npm run db:seed:prod   # solo la primera vez
npm ci && npm run build -w @entours/shared && npm run build -w @entours/web   # genera apps/web/dist
```

Caddy (HTTPS automático) como proxy, en `/etc/caddy/Caddyfile`:

```
entoursrd.com {
  encode gzip
  handle /api/* { reverse_proxy 127.0.0.1:4000 }
  handle /sitemap.xml { reverse_proxy 127.0.0.1:4000 }
  handle {
    root * /ruta/EntoursRD/apps/web/dist
    try_files {path} /index.html
    file_server
  }
}
```

Actualizar: `git pull && docker compose --env-file .env.production up -d --build` y volver a
compilar la web.

## 4. Variables de entorno de producción

Todas están explicadas en `apps/api/.env.example`. En producción la API **no arranca** si:
`JWT_ACCESS_SECRET` es el de ejemplo o tiene menos de 32 caracteres, `PUBLIC_SITE_URL` no es
`https://…` o apunta a localhost, o `CORS_ORIGINS` incluye localhost. El seed se niega a crear el
administrador con la contraseña de ejemplo o con menos de 12 caracteres.

| Variable | Valor en producción |
| --- | --- |
| `NODE_ENV` | `production` (ya viene en la imagen) |
| `DATABASE_URL` | Cadena de conexión de PostgreSQL |
| `PUBLIC_SITE_URL` | `https://entoursrd.com` |
| `CORS_ORIGINS` | `https://entoursrd.com` (varios separados por coma) |
| `JWT_ACCESS_SECRET` | `openssl rand -hex 48` (no reutilizar el de desarrollo) |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | Solo para el primer seed; luego se pueden quitar |
| `SEED_DEMO_DATA` | `true` para cargar los tours de enero como datos iniciales; `false` para empezar vacío |
| `UPLOAD_DIR` | `/data/uploads` (ya viene en la imagen; montar disco persistente) |
| `AUTOMATIONS_ENABLED` / `AUTOMATIONS_INTERVAL_MIN` | `true` / `15`. Con varias instancias, el candado en la base evita dobles ejecuciones |
| `POSTGRES_PASSWORD` | Solo con `docker-compose.yml` |
| `SMTP_URL`, `MAIL_FROM`, `WHATSAPP_*`, `AZUL_*`, `CARDNET_*` | Vacías hasta contratar y conectar cada servicio. Mientras estén vacías no se envía nada ni se cobra en línea |

## 5. Respaldos

* Si la base es administrada, activa los respaldos diarios del proveedor y prueba una restauración.
* En un VPS: `scripts/backup-db.sh` (pg_dump comprimido, conserva los últimos 14). Ejemplo de cron:
  `0 3 * * * cd /ruta/EntoursRD && DATABASE_URL=… ./scripts/backup-db.sh /var/backups/entoursrd`.
  Copia esa carpeta fuera del servidor.
* Respalda también el volumen de documentos (`/data/uploads`).
* Restaurar: `pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" archivo.dump`.

## 6. Lista de verificación antes de salir en vivo

- [ ] CI en verde en `main` (pruebas, tipos, compilación e imagen Docker).
- [ ] Variables de producción definidas; secreto JWT nuevo; sin `.env` en el repositorio.
- [ ] `/api/health` responde `{"ok":true}` en el dominio final.
- [ ] Seed ejecutado; administrador creado con contraseña fuerte; usuarios del equipo con su rol.
- [ ] Datos reales confirmados por EntoursRD: capacidad, tarifas de grupo y privada, depósito,
      costos y política de cancelación. Mientras tanto se muestran como "Datos iniciales".
- [ ] Fotos originales en alta resolución, correo de contacto y datos bancarios para transferencias.
- [ ] Reserva de prueba de punta a punta en el dominio final y anulación del pago de prueba.
- [ ] Disco persistente de documentos y respaldo diario verificados (restaurar una copia).
- [ ] Netlify reenviando `/api/*` (o el proxy del VPS) y HTTPS activo.
- [ ] Textos legales revisados por EntoursRD (privacidad, términos, política de cancelación).
- [ ] Ninguna pasarela, correo o WhatsApp aparece como conectado si no lo está.

## 7. Seguridad (resumen de la revisión)

* Sesión: token de acceso de 15 min en memoria + cookie `httpOnly`, `Secure`, `SameSite=Strict`
  con rotación; contraseñas con bcrypt; límites de intentos en login, registro y recuperación.
* Permisos por rol en cada ruta del panel; cada usuario ve solo sus módulos.
* Validación con Zod en frontend y backend; errores sin detalles internos.
* Helmet, CORS restringido, límite de tamaño de petición, `trust proxy` para la IP real detrás del proxy.
* Documentos fuera de la carpeta pública, tipo comprobado por contenido y descarga solo con sesión.
* CSV protegidos contra inyección de fórmulas; exportaciones registradas en la bitácora.
* `npm audit --omit=dev` reporta avisos en dependencias internas de la herramienta de Prisma
  (`prisma`, que solo se usa para migraciones). La corrección exige Prisma 7, un cambio mayor que
  conviene hacer aparte y probado. No afectan al código que atiende peticiones.

## 8. Pendiente (no incluido en esta fase)

* Conectar pasarela de pago (Azul o CardNET), correo (SMTP) y WhatsApp Business cuando haya
  credenciales y contratos. El código está preparado; no se simulan.
* Facturación electrónica / DGII: la arquitectura separa ventas, cobros y comprobantes, pero no
  existe cumplimiento fiscal hasta implementarlo y validarlo.
* Portal del cliente `/mi-cuenta` (reservas, pagos, puntos y opiniones).
