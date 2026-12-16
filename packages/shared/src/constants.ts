/** Catálogos compartidos entre frontend y backend. Los valores (keys) son los que se guardan en la base de datos. */

export const TOUR_CATEGORIES = {
  BEACH: 'Playas',
  MOUNTAIN: 'Montañas',
  RIVER: 'Ríos',
  CAMPING: 'Camping',
  ADVENTURE: 'Aventuras',
  FAMILY: 'Excursiones familiares',
  EVENT: 'Eventos',
  SOCIAL: 'Experiencias sociales',
} as const;
export type TourCategory = keyof typeof TOUR_CATEGORIES;
export const TOUR_CATEGORY_KEYS = Object.keys(TOUR_CATEGORIES) as TourCategory[];

export const BOOKING_STATUS = {
  PENDING: 'Pendiente',
  CONFIRMED: 'Confirmada',
  PARTIALLY_PAID: 'Abonada',
  PAID: 'Pagada',
  CANCELLED: 'Cancelada',
  COMPLETED: 'Completada',
} as const;
export type BookingStatus = keyof typeof BOOKING_STATUS;

export const BOOKING_TYPES = {
  INDIVIDUAL: 'Individual',
  GROUP: 'Grupal',
  PRIVATE: 'Privada',
  CORPORATE: 'Empresa',
} as const;
export type BookingType = keyof typeof BOOKING_TYPES;

/**
 * Métodos de pago. `available: false` significa que la integración está preparada
 * pero NO conectada: el frontend no debe permitir elegirla.
 */
export const PAYMENT_METHODS = {
  TRANSFER: { label: 'Transferencia bancaria', available: true },
  CASH: { label: 'Efectivo en punto de pago', available: true },
  CARD_AZUL: { label: 'Tarjeta (Azul)', available: false },
  CARD_CARDNET: { label: 'Tarjeta (CardNET)', available: false },
  OTHER: { label: 'Otro (registro manual)', available: false },
} as const;
export type PaymentMethod = keyof typeof PAYMENT_METHODS;
export const ONLINE_SELECTABLE_PAYMENT_METHODS = (Object.keys(PAYMENT_METHODS) as PaymentMethod[]).filter(
  (k) => PAYMENT_METHODS[k].available,
);

export const PAYMENT_PLANS = {
  FULL: 'Pago completo',
  DEPOSIT: 'Reservar con abono',
} as const;
export type PaymentPlan = keyof typeof PAYMENT_PLANS;

export const CURRENCIES = { DOP: 'RD$', USD: 'US$' } as const;
export type Currency = keyof typeof CURRENCIES;

export const ROLE_KEYS = ['ADMIN', 'MANAGER', 'SALES', 'OPERATIONS', 'ACCOUNTING', 'GUIDE', 'CUSTOMER'] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

/** Permisos granulares. Formato `modulo.accion`. */
export const PERMISSIONS = [
  'dashboard.view',
  'tours.read',
  'tours.write',
  'bookings.read',
  'bookings.write',
  'payments.read',
  'payments.write',
  'customers.read',
  'customers.write',
  'crm.read',
  'crm.write',
  'finance.read',
  'finance.write',
  'suppliers.read',
  'suppliers.write',
  'logistics.read',
  'logistics.write',
  'staff.read',
  'staff.write',
  'documents.read',
  'documents.write',
  'reports.view',
  'marketing.read',
  'marketing.write',
  'users.manage',
  'audit.read',
  'assignments.own',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const all = [...PERMISSIONS];
export const ROLE_PERMISSIONS: Record<RoleKey, readonly Permission[]> = {
  ADMIN: all,
  MANAGER: all.filter((p) => p !== 'users.manage'),
  SALES: [
    'dashboard.view', 'tours.read', 'bookings.read', 'bookings.write', 'payments.read',
    'customers.read', 'customers.write', 'crm.read', 'crm.write', 'marketing.read',
  ],
  OPERATIONS: [
    'dashboard.view', 'tours.read', 'tours.write', 'bookings.read', 'logistics.read', 'logistics.write',
    'staff.read', 'staff.write', 'suppliers.read', 'documents.read', 'documents.write',
  ],
  ACCOUNTING: [
    'dashboard.view', 'tours.read', 'bookings.read', 'payments.read', 'payments.write', 'finance.read', 'finance.write',
    'suppliers.read', 'suppliers.write', 'reports.view', 'documents.read', 'documents.write',
  ],
  GUIDE: ['assignments.own'],
  CUSTOMER: [],
};

export const ROLE_LABELS: Record<RoleKey, string> = {
  ADMIN: 'Administrador',
  MANAGER: 'Gerente',
  SALES: 'Ventas',
  OPERATIONS: 'Operaciones',
  ACCOUNTING: 'Contabilidad',
  GUIDE: 'Guía',
  CUSTOMER: 'Cliente',
};

/** Datos de contacto reales de la marca (fuente: perfil de Instagram @entoursrd). */
export const BRAND = {
  name: 'EntoursRD',
  slogan: 'Tu aventura empieza aquí',
  tagline: 'Más que tours, somos una vibra',
  whatsapp: '18492229070',
  phoneDisplay: '+1 (849) 222-9070',
  instagram: 'https://www.instagram.com/entoursrd/',
  instagramHandle: '@entoursrd',
  facebook: 'https://www.facebook.com/Entoursrd',
  meetingPoint: 'Plaza Sambil, puerta Kennedy, Santo Domingo',
} as const;

export const SUPPLIER_TYPES = {
  TRANSPORT: 'Transporte',
  RESTAURANT: 'Restaurante',
  HOTEL: 'Hotel / hospedaje',
  GUIDE: 'Guía turístico',
  ACTIVITY_OPERATOR: 'Operador de actividades',
  EQUIPMENT: 'Equipos',
  OTHER: 'Otro',
} as const;

export const EMPLOYEE_ROLES = {
  GUIDE: 'Guía',
  COORDINATOR: 'Coordinador/a',
  DRIVER: 'Conductor/a',
  ADMIN_STAFF: 'Administrativo',
  OTHER: 'Otro',
} as const;

export const EMPLOYMENT_STATUS = { ACTIVE: 'Activo', INACTIVE: 'Inactivo', ON_LEAVE: 'De licencia' } as const;
export const VEHICLE_STATUS = { AVAILABLE: 'Disponible', IN_SERVICE: 'En servicio', MAINTENANCE: 'Mantenimiento', INACTIVE: 'Inactivo' } as const;
export const TOUR_STATUS = { DRAFT: 'Borrador', PUBLISHED: 'Publicado', ARCHIVED: 'Archivado' } as const;
export const TOUR_DATE_STATUS = { OPEN: 'Abierta', CLOSED: 'Cerrada', CANCELLED: 'Cancelada', COMPLETED: 'Realizada' } as const;
export const PAYABLE_STATUS = { PENDING: 'Pendiente', PARTIAL: 'Pago parcial', PAID: 'Pagada', VOIDED: 'Anulada' } as const;
export const ATTENDANCE_STATUS = { PENDING: 'Sin marcar', PRESENT: 'Presente', ABSENT: 'Ausente' } as const;

// ───────────── CRM y marketing ─────────────
export const CUSTOMER_SEGMENTS = { NEW: 'Nuevo', FREQUENT: 'Frecuente', VIP: 'VIP', INACTIVE: 'Inactivo', POTENTIAL: 'Potencial' } as const;
export type CustomerSegment = keyof typeof CUSTOMER_SEGMENTS;
export const LEAD_STATUS = { NEW: 'Nuevo', CONTACTED: 'Contactado', QUALIFIED: 'Calificado', CONVERTED: 'Convertido en cliente', DISCARDED: 'Descartado' } as const;
/** Etapas del embudo comercial, en el orden en que se muestran las columnas. */
export const OPPORTUNITY_STAGES = {
  NEW: 'Nuevo',
  CONTACTED: 'Contactado',
  INTERESTED: 'Interesado',
  QUOTE_SENT: 'Cotización enviada',
  BOOKING_PENDING: 'Reserva pendiente',
  BOOKING_CONFIRMED: 'Reserva confirmada',
  WON: 'Ganado',
  LOST: 'Perdido',
} as const;
export type OpportunityStage = keyof typeof OPPORTUNITY_STAGES;
export const INTERACTION_TYPES = { CALL: 'Llamada', WHATSAPP: 'WhatsApp', EMAIL: 'Correo', MEETING: 'Reunión', NOTE: 'Nota' } as const;
export const TASK_STATUS = { OPEN: 'Pendiente', DONE: 'Hecha', CANCELLED: 'Cancelada' } as const;
export const CAMPAIGN_STATUS = { DRAFT: 'Borrador', ACTIVE: 'Activa', PAUSED: 'Pausada', FINISHED: 'Terminada' } as const;
export const CAMPAIGN_TYPES = {
  SEASON: 'Temporada',
  DESTINATION: 'Destino',
  FREQUENT: 'Clientes frecuentes',
  REACTIVATION: 'Reactivación de inactivos',
  REFERRAL: 'Referidos',
  OTHER: 'Otra',
} as const;
export const MESSAGE_CHANNELS = { EMAIL: 'Correo', WHATSAPP: 'WhatsApp', INTERNAL: 'Interno' } as const;
