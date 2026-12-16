# EntoursRD — Plataforma turística, reservas, CRM y ERP

> *Tu aventura empieza aquí.* Plataforma de EntoursRD para vender, organizar y administrar
> excursiones en República Dominicana desde un solo sistema.

| Módulo | Estado |
| --- | --- |
| Web pública (inicio, catálogo, ficha de tour, destinos, nosotros, galería, contacto) | ✅ Fase 3 |
| Motor de reservas (8 pasos, capacidad, lista de espera, cupones, abonos) | ✅ Fase 4 |
| API, base de datos, autenticación, roles y permisos, auditoría | ✅ Fase 5 (base) |
| Panel `/admin` (ERP: dashboard, tours, finanzas, proveedores, transporte, personal) | ⏳ Fase 6 |
| CRM (pipeline Kanban, seguimiento, campañas) | ⏳ Fase 7 (tablas y captura de prospectos listas) |
| Automatizaciones (WhatsApp, correo, recordatorios) | ⏳ Fase 8 (interfaces preparadas, sin conectar) |
| Reportes y exportaciones | ⏳ Fase 9 |
| Portal del cliente `/mi-cuenta` y fidelización | ⏳ (API de registro/login lista) |

La arquitectura, el modelo de datos y las decisiones de seguridad están en
[`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md).

## Estructura

```
apps/
  web/        Frontend: React 19 + Vite + TypeScript + Tailwind CSS 4 + React Router
  api/        Backend: Node 22 + Express 5 + Prisma 6 + PostgreSQL
packages/
  shared/     Catálogos, cálculo de precios y validaciones Zod usados por web y API
docs/         Documentación técnica
ENTOURSRD/    Sitio estático anterior (HTML + Bootstrap). Se conserva como referencia;
              sus fotos y logo se migraron a apps/web/public/images.
```

## Puesta en marcha local

Requisitos: Node.js 22+, PostgreSQL 14+.

```bash
npm install
cp apps/api/.env.example apps/api/.env      # ajusta DATABASE_URL y JWT_ACCESS_SECRET
npm run db:migrate                           # crea las tablas
npm run db:seed                              # roles, permisos, admin inicial y tours de demostración
npm run dev                                  # API en :4000 y web en http://localhost:5173
```

El seed crea el usuario administrador definido en `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`.
Cambia esa contraseña antes de usar el sistema en serio.

### Datos de demostración

Con `SEED_DEMO_DATA=true` se cargan los 8 tours de enero publicados en Instagram (precios e
inclusiones reales). **Las fechas, cupos, tarifas grupales/privadas, abonos y estructuras de costo
son de ejemplo** y están marcados con `isDemo = true`; la web muestra la etiqueta "Fechas de ejemplo".
No se crean clientes ni opiniones ficticias.

## Pruebas

```bash
npm test          # precios (shared), API contra PostgreSQL real (apps/api) y frontend (apps/web)
npm run typecheck
npm run build
```

Las pruebas de la API usan `TEST_DATABASE_URL` (por defecto `entours_test`), aplican las migraciones
y vacían las tablas entre pruebas. Cubren, entre otros: sobreventa con reservas concurrentes,
reservas duplicadas, idempotencia, cupones, abonos → pagado, cancelación y reprogramación con
liberación de cupos, permisos por rol, rotación de sesiones y recuperación de contraseña.

## Variables de entorno

Documentadas en [`apps/api/.env.example`](apps/api/.env.example). En el frontend solo existe
`VITE_API_URL` (opcional; por defecto usa la misma URL con el proxy `/api`).

## Integraciones

| Integración | Estado |
| --- | --- |
| Azul, CardNET | Preparadas (`apps/api/src/integrations/payments.ts`), **no conectadas**. La web las muestra como "Próximamente" y la API las rechaza. |
| Transferencia, efectivo, abonos | Funcionan con registro manual del pago por el equipo. |
| Correo (SMTP) y WhatsApp Business | Interfaz preparada (`integrations/messaging.ts`), **no conectada**: no se envía nada todavía. |
| Google Maps | Mapa embebido en cada excursión. |
| Facturación electrónica DGII | No implementada. El sistema **no** declara cumplimiento fiscal. |
