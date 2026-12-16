# Arquitectura de EntoursRD

## 1. Visión general

```
┌─────────────────────────┐      /api (JSON)      ┌──────────────────────────┐      ┌──────────────┐
│ apps/web (React SPA)    │ ───────────────────▶ │ apps/api (Express)        │ ───▶ │ PostgreSQL   │
│ web pública, reservas,  │ ◀─────────────────── │ módulos: auth, catálogo,  │      │ (Prisma)     │
│ /admin y /mi-cuenta*    │   cookie httpOnly     │ reservas, leads, admin…   │      └──────────────┘
└─────────────────────────┘   (refresh token)     │ integraciones (pagos,     │
          ▲                                        │ mensajería) desacopladas  │
          │ packages/shared: precios + Zod ────────┴──────────────────────────┘
```

* **Monorepo npm workspaces.** Un solo `npm install`, tipos compartidos y una sola fuente de
  verdad para validaciones y cálculo de precios (`packages/shared`). El frontend muestra el mismo
  total que el backend guarda.
* **API REST versionable** pensada para una futura app móvil de clientes y empleados: no depende
  del HTML, devuelve JSON con errores uniformes `{ error: { code, message, fields? } }`.
* **SPA con carga diferida por página.** SEO: títulos/meta por página (React 19), JSON-LD
  (TravelAgency, TouristTrip, FAQPage), `robots.txt` y `sitemap.xml` dinámico desde la API.
  Siguiente mejora recomendada: prerender/SSR de las páginas públicas para buscadores que no
  ejecutan JavaScript.

## 2. Módulos del backend (`apps/api/src/modules`)

| Módulo | Rutas | Notas |
| --- | --- | --- |
| auth | `/api/auth/register, login, refresh, logout, me, forgot-password, reset-password` | bcrypt (12 rondas), bloqueo tras 5 intentos (15 min), refresh rotativo con detección de reutilización |
| catalog | `/api/tours`, `/api/tours/:slug`, `/api/destinations`, `/api/tour-dates/upcoming`, `/api/reviews/featured` | Solo tours `PUBLISHED`. Nunca expone costos internos |
| bookings | `/api/bookings/quote`, `/api/bookings`, `/api/bookings/lookup`, `/api/waitlist` | Ver §4 |
| leads | `/api/contact` | Crea prospecto + oportunidad CRM + notificación. Campo trampa anti-spam |
| admin/bookings | `/api/admin/bookings…` (buscar, confirmar, completar, cancelar, reprogramar, registrar pago) | Protegido por permisos |
| admin/dashboard | `/api/admin/dashboard?from&to` | Ventas brutas, cobros, por cobrar, salidas, top tours, serie diaria/mensual. Bloque financiero solo con `finance.read` |
| admin/tours | `/api/admin/tours…` (CRUD, estado, salidas, fotos, extras, costos, rentabilidad, destinos) | Costos visibles solo con `finance.read`; extras vendidos se desactivan, no se borran |
| admin/finance | `/api/admin/finance/expenses, other-incomes, receivables, payables…` | Anulación con motivo; pagos a proveedor con bloqueo de fila y gasto automático |
| admin/operations | `/api/admin/suppliers, vehicles, employees, operations…` | CRUD genérico (`admin/crud.ts`), asignaciones sin choque de vehículo, manifiesto y asistencia |
| admin/documents | `/api/admin/documents…` | Archivos fuera de la carpeta pública, tipo verificado por firma, descarga autenticada |
| admin/users | `/api/admin/users`, `/api/admin/audit`, `/api/admin/search` | Al cambiar rol o desactivar se revocan las sesiones |
| admin/customers | `/api/admin/customers…` (lista con totales, ficha, alta, edición, consentimiento) | Vendido/cobrado calculado en una sola consulta; alta de consentimiento exige evidencia |
| admin/crm | `/api/admin/crm/summary, staff, leads, pipeline, opportunities, interactions, tasks` | Kanban con posiciones por columna; perder exige motivo; cambios de etapa en la bitácora |
| admin/campaigns | `/api/admin/campaigns…` (audiencia, CSV, cupones, estado) | Audiencia solo con consentimiento y sin demo; no envía mensajes (canales sin conectar) |
| admin/automations | `/api/admin/automations…`, `/api/admin/messages`, `/api/admin/notifications` | Reglas en `src/automations/` (idempotentes), programador con candado en BD, registro de mensajes, avisos con lectura por persona |
| admin/reports | `/api/admin/reports/{sales,collections,departures,tours,customers,expenses}` | JSON `{columns, rows, totals}` o `?format=csv` (`lib/csv.ts`); rentabilidad y gastos exigen `finance.read`; exportaciones auditadas |
| account | `/api/account…`, `/api/auth/password` | Portal del cliente: todo filtrado por `req.user.customerId`; opiniones pendientes hasta moderación |
| admin/reviews | `/api/admin/reviews` | Moderación de opiniones (`customers.read` / `customers.write`) |
| public/unsubscribe | `POST /api/unsubscribe` | Baja con token HMAC del id del cliente (`lib/unsubscribe.ts`) |
| seo | `/sitemap.xml` | |

## 3. Base de datos

Esquema completo en `apps/api/prisma/schema.prisma` (incluye ya las tablas de ERP y CRM de las
fases siguientes). Tablas principales:

* Seguridad: `users`, `roles`, `permissions`, `role_permissions`, `sessions`, `password_reset_tokens`, `audit_logs`
* Catálogo: `destinations`, `tours`, `tour_images`, `tour_dates`, `addons`, `tour_cost_items`
* Reservas: `customers`, `bookings`, `booking_participants`, `booking_addons`, `waitlist_entries`, `payments`, `coupons`, `reviews`, `loyalty_transactions`, `favorites`
* Finanzas: `expense_categories`, `expenses`, `other_incomes`, `suppliers`, `supplier_invoices`, `supplier_payments`
* Operaciones: `vehicles`, `employees`, `tour_assignments`, `documents`
* CRM/marketing: `leads`, `sales_opportunities`, `interactions`, `tasks`, `campaigns`, `message_templates`, `notifications`

Restricciones añadidas en la migración inicial (además de PK/FK/índices):

* `tour_dates.seatsBooked` entre 0 y `capacity` (**la base de datos impide la sobreventa**).
* Índice único parcial: un cliente no puede tener dos reservas no canceladas en la misma salida.
* Montos no negativos en reservas; pagos, gastos y facturas > 0; cupones porcentuales ≤ 100;
  `usedCount ≤ maxUses`; calificaciones 1–5.
* Dinero en `DECIMAL(12,2)` y cálculos en centavos enteros. Los registros financieros se anulan
  (`status`), no se borran.

## 4. Motor de reservas

1. `POST /api/bookings` valida con Zod (mismo esquema que el formulario).
2. Abre una transacción y bloquea la salida con `SELECT … FOR UPDATE`.
3. Verifica estado, fecha, cupos, duplicado del cliente y cupón (también bloqueado).
4. Calcula el precio con `packages/shared/pricing.ts` (adultos, niños, tarifa grupal, privada, extras, cupón, abono).
5. Crea la reserva con código único `ENT-XXXXXX`, participantes y extras; incrementa `seatsBooked`.
6. Notifica a Ventas y registra auditoría. Tras confirmar la transacción intenta enviar el correo (canal no conectado hoy).

* **Idempotencia:** cada formulario envía `idempotencyKey`; reenvíos o doble clic devuelven la misma reserva.
* **Tour privado:** ocupa la salida completa (`seatsReserved = capacity`).
* **Estados:** `PENDING` (Pendiente) → `CONFIRMED` (Confirmada) → `PARTIALLY_PAID` (Abonada) → `PAID` (Pagada) → `COMPLETED` (Completada); `CANCELLED` (Cancelada) libera cupos.
  El estado de pago se deriva **solo** de pagos `COMPLETED`: una reserva pendiente no cuenta como dinero recibido.
* **Reprogramación:** bloquea ambas salidas en orden fijo (evita interbloqueos) y verifica capacidad.
* **Fidelización:** al completar se acredita 1 punto por cada RD$100 efectivamente pagados.

## 5. Seguridad

* Access token JWT HS256 de 15 min (en memoria del cliente) + refresh token aleatorio en cookie
  `httpOnly; SameSite=Strict; Secure` (prod), guardado solo como hash SHA-256 en `sessions`.
* Permisos granulares `modulo.accion` por rol (ver `packages/shared/src/constants.ts`):
  ADMIN, MANAGER, SALES, OPERATIONS, ACCOUNTING, GUIDE, CUSTOMER. `requirePermission()` protege cada ruta interna.
* Helmet, CORS restringido, límite de 200 kB por petición, rate limiting general / auth / formularios.
* Bitácora `audit_logs` para login, registros, pagos, cambios de estado.
* Mensajes de error que no revelan si un correo existe.
* Errores internos se registran en el log y el cliente recibe un mensaje genérico.

## 6. Integraciones

Cada integración externa vive en `apps/api/src/integrations` detrás de una interfaz. Hoy **ninguna
pasarela ni canal de mensajería está conectado**; el código lo refleja (`isConfigured() === false`)
y la interfaz lo muestra como "Próximamente". No se simulan envíos ni cobros.

## 7. Plan de fases

| Fase | Contenido | Estado |
| --- | --- | --- |
| 1 | Análisis y arquitectura | ✅ |
| 2 | Sistema de diseño (tokens en `apps/web/src/index.css`, componentes en `components/ui`) | ✅ |
| 3 | Web pública | ✅ |
| 4 | Reservas | ✅ |
| 5 | Backend, autenticación, seguridad | ✅ base |
| 6 | ERP `/admin` | ✅ |
| 7 | CRM | ✅ |
| 8 | Automatización | ✅ |
| 9 | Reportes | ✅ |
| 10 | Pruebas, despliegue, documentación de producción ([DESPLIEGUE.md](DESPLIEGUE.md)) | ✅ guía; hosting por elegir |
| — | Portal del cliente `/mi-cuenta` | ✅ |
