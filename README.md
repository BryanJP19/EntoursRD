# EntoursRD — Plataforma turística, reservas, CRM y ERP

> *Tu aventura empieza aquí.* Plataforma de EntoursRD para vender, organizar y administrar
> excursiones en República Dominicana desde un solo sistema.

| Módulo | Estado |
| --- | --- |
| Web pública (inicio, catálogo, ficha de tour, destinos, nosotros, galería, contacto) | ✅ Fase 3 |
| Motor de reservas (8 pasos, capacidad, lista de espera, cupones, abonos) | ✅ Fase 4 |
| API, base de datos, autenticación, roles y permisos, auditoría | ✅ Fase 5 (base) |
| Panel `/admin` (ERP: resumen, reservas, tours y rentabilidad, operación y asistencia, finanzas, proveedores, vehículos, personal, documentos, usuarios, bitácora) | ✅ Fase 6 |
| CRM (clientes, embudo Kanban, prospectos, seguimientos, campañas con consentimiento y cupones) | ✅ Fase 7 |
| Automatizaciones (recordatorios, seguimientos, lista de espera, avisos internos, registro de mensajes) | ✅ Fase 8 (correo y WhatsApp sin conectar: los mensajes quedan redactados para envío manual) |
| Reportes y exportaciones (ventas, cobros, rentabilidad por salida y por tour, clientes, gastos; CSV) | ✅ Fase 9 |
| Despliegue: imagen Docker de la API, configuración de Netlify, CI, respaldos y lista de verificación | ✅ Fase 10 (guía lista; falta elegir hosting) |
| Portal del cliente `/mi-cuenta` (reservas, pagos, puntos, favoritos, perfil, preferencias, opiniones moderadas) | ✅ |

La arquitectura, el modelo de datos y las decisiones de seguridad están en
[`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md). Cómo publicarla en producción, en
[`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md).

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

Con `SEED_DEMO_DATA=true` se cargan los 8 tours de enero publicados en Instagram: precios, fechas,
paradas, inclusiones y fotos salen de los flyers. **Los cupos (30), las tarifas grupales/privadas,
los abonos, la política de cancelación y las estructuras de costo son supuestos** y los tours quedan
marcados con `isDemo = true`; la web y el panel muestran la etiqueta "Datos iniciales".
No se crean clientes, reservas ni opiniones ficticias.

### Panel interno (`/admin`)

Entra en `http://localhost:5173/admin` con el usuario administrador del seed. Desde **Usuarios** se
crean las cuentas del equipo con su rol; cada rol ve solo sus módulos:

| Rol | Módulos |
| --- | --- |
| Administrador | Todo, incluida la gestión de usuarios y la bitácora |
| Gerente | Todo menos la gestión de usuarios |
| Ventas | Resumen (sin cifras de costos), reservas, clientes, CRM, campañas (solo lectura), tours (sin costos) |
| Operaciones | Resumen, reservas, tours, operación, vehículos, personal, documentos |
| Contabilidad | Resumen completo, reservas y pagos, tours con rentabilidad, finanzas, proveedores, documentos |

Reglas financieras del panel:

- **Ventas brutas** = valor de las reservas no canceladas creadas en el periodo. No es dinero recibido.
- **Cobrado** = solo pagos confirmados. Una reserva pendiente es una cuenta por cobrar.
- **Resultado de caja** = cobros + otros ingresos − gastos. **Beneficio estimado** = ingreso esperado
  de las salidas del periodo − costos planificados del tour.
- Pagar una factura de proveedor crea automáticamente el gasto correspondiente (no se registra dos veces).
- Gastos, ingresos y facturas no se borran: se **anulan** con motivo, que queda en la bitácora.
- El módulo es un control de gestión interno: no emite comprobantes fiscales ni declara cumplimiento con la DGII.

Reglas del CRM y las campañas:

- Los prospectos llegan del formulario de contacto. Al convertirlos en cliente solo se conserva el
  permiso de promociones si la persona marcó la casilla.
- Un cliente creado a mano no recibe promociones. Para darle el alta hay que anotar la evidencia
  (cómo y cuándo lo autorizó); la baja es inmediata. Ambos cambios quedan en la bitácora.
- La audiencia de una campaña excluye siempre a quien no autorizó, se dio de baja o es dato de demostración.
- El correo y WhatsApp **no están conectados**: el panel no envía mensajes. Se puede exportar la
  audiencia autorizada (CSV con el enlace de baja de cada persona, `PUBLIC_SITE_URL/baja?t=…`) para
  un envío manual. Los resultados se miden con los cupones de la campaña, que solo valen mientras
  la campaña está activa.
- El segmento del cliente lo decide el equipo; el sistema solo sugiere "Frecuente" (3+ viajes) o
  "Inactivo" (12 meses sin viajar).

Automatizaciones (`/admin/automatizaciones`, solo Administración y Gerencia):

| Regla | Qué hace | Por defecto |
| --- | --- | --- |
| Recordatorio del viaje | Mensaje el día antes de la salida (reservas confirmadas o con pago) | Activa |
| Balance pendiente | Mensaje con lo que falta cuando la salida está cerca; se repite cada N días como máximo | Activa (7 días antes, cada 3) |
| Reservas sin pago | Crea un seguimiento en el CRM y avisa a ventas | Activa (48 h) |
| Prospectos sin contactar | Aviso interno a ventas | Activa (24 h) |
| Lista de espera | Si se liberan cupos, avisa en orden a quien cabe y a ventas | Activa |
| Segmentos | Aplica el segmento sugerido (Frecuente / Inactivo) | Apagada |

- Corren dentro de la API cada `AUTOMATIONS_INTERVAL_MIN` minutos (`AUTOMATIONS_ENABLED`), con un candado
  en la base de datos para no ejecutarse dos veces a la vez. También hay botón "Ejecutar ahora".
- Cada caso se atiende una sola vez (clave de deduplicación por reserva, prospecto o persona).
- Los mensajes **no se envían**: correo y WhatsApp no están conectados. Quedan en `/admin/mensajes`
  con el texto listo, un enlace para abrirlo en WhatsApp o el correo, y el botón "Ya lo envié".
  Los mensajes de marketing sin consentimiento se omiten y quedan registrados como omitidos.
  El texto de los correos de contraseña no se guarda.
- Las plantillas se editan desde el panel; solo admiten las variables que ya tenían.
- La campana del panel muestra los avisos internos por rol; cada persona los marca como leídos por separado.

Portal del cliente (`/entrar`, `/crear-cuenta`, `/recuperar`, `/restablecer`, `/mi-cuenta`):

- El cliente ve solo sus reservas (por su ficha de cliente, nunca por ids enviados desde el navegador),
  con total, pagado y pendiente, y los pagos registrados. Si reservó como invitado, al crear la cuenta
  con el mismo correo ve sus reservas anteriores.
- Puntos: 1 por cada RD$100 pagados al completar un viaje. El canje no está implementado hasta que
  EntoursRD defina sus condiciones.
- Favoritos desde la página de cada tour; perfil, cambio de contraseña (cierra las demás sesiones) y
  consentimiento de promociones (dar o retirar queda registrado con su origen).
- Opiniones solo de viajes completados, una por reserva. Quedan pendientes hasta que el equipo las
  publique en `/admin/opiniones`.
- El sitio público no consulta la sesión: solo lo hacen estas páginas y el botón de favoritos al usarlo.

Reportes (`/admin/reportes`, permiso `reports.view`; los de rentabilidad y gastos exigen además `finance.read`):

| Reporte | Agrupación | Qué mide |
| --- | --- | --- |
| Ventas | día, mes, tour, canal, tipo | Ventas brutas de reservas creadas en el periodo, cobrado de esas reservas, por cobrar, ticket promedio; canceladas aparte |
| Cobros | método, día, mes | Dinero recibido por fecha de cobro, devoluciones y neto |
| Rentabilidad por salida / por tour | — | Ocupación, ingreso esperado, cobrado, costo y beneficio **estimados** (costos planificados) y resultado **real** (cobrado − gastos registrados), punto de equilibrio |
| Clientes | — | Compradores del periodo, clientes que repiten, nuevos y segmentos (sin registros de demostración) |
| Gastos e ingresos | categoría, proveedor, mes | Gastos no anulados, otros ingresos y resultado de caja |

- Cada reporte se exporta a CSV (UTF-8 con BOM para Excel, fila TOTAL, celdas protegidas contra fórmulas).
  Cada exportación queda en la bitácora (`report.export`).
- Ninguna cifra es un estado financiero oficial ni implica cumplimiento con la DGII.

Los documentos se guardan en `UPLOAD_DIR` (fuera de la carpeta pública) y solo se descargan con sesión.
Se aceptan PDF, JPG, PNG y WEBP; el tipo se comprueba por el contenido del archivo, no por la extensión.

## Pruebas

```bash
npm test          # precios (shared), API contra PostgreSQL real (apps/api) y frontend (apps/web)
npm run typecheck
npm run build
```

Las pruebas de la API usan `TEST_DATABASE_URL` (por defecto `entours_test`), aplican las migraciones
y vacían las tablas entre pruebas. Cubren, entre otros: sobreventa con reservas concurrentes,
reservas duplicadas, idempotencia, cupones, abonos → pagado, cancelación y reprogramación con
liberación de cupos, permisos por rol, rotación de sesiones y recuperación de contraseña; y en el
ERP: visibilidad de costos por rol, publicación de tours, rentabilidad y punto de equilibrio, ventas
brutas vs. cobros, anulación de gastos, cuentas por pagar con pagos parciales, asignación de
vehículos sin choques, asistencia, subida segura de documentos y gestión de usuarios; y en el
CRM: vendido vs. cobrado por cliente, consentimiento con evidencia, enlace de baja firmado,
conversión de prospectos, movimiento en el embudo, seguimientos vencidos, audiencia de campañas
solo con consentimiento, CSV sin inyección de fórmulas y cupones ligados al estado de la campaña;
y en automatizaciones: mensajes registrados sin simular envíos, recordatorios sin duplicados,
seguimientos de reservas sin pago, lista de espera por orden y tamaño, reglas apagadas,
validación de parámetros y plantillas, y avisos internos con lectura por persona; y en reportes:
ventas brutas vs. cobrado vs. canceladas, cobros netos, beneficio estimado vs. resultado real por salida,
permisos de finanzas, CSV con fila TOTAL y validación del periodo; y en el portal del cliente: solo
reservas propias, perfil validado, consentimiento con evidencia, opiniones solo de viajes completados y
moderadas, cambio de contraseña que cierra las otras sesiones y favoritos solo de tours publicados.

## Variables de entorno

Documentadas en [`apps/api/.env.example`](apps/api/.env.example). En el frontend solo existe
`VITE_API_URL` (opcional; por defecto usa la misma URL con el proxy `/api`). En producción conviene
dejarlo vacío y servir la API bajo el mismo dominio (ver [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md)).

## Integraciones

| Integración | Estado |
| --- | --- |
| Azul, CardNET | Preparadas (`apps/api/src/integrations/payments.ts`), **no conectadas**. La web las muestra como "Próximamente" y la API las rechaza. |
| Transferencia, efectivo, abonos | Funcionan con registro manual del pago por el equipo. |
| Correo (SMTP) y WhatsApp Business | Interfaz preparada (`integrations/messaging.ts`), **no conectada**: no se envía nada todavía. |
| Google Maps | Mapa embebido en cada excursión. |
| Facturación electrónica DGII | No implementada. El sistema **no** declara cumplimiento fiscal. |
