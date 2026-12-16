import type { LucideIcon } from 'lucide-react';
import { LayoutDashboard, Map, Ticket, Bus, Wallet, Truck, Users, FileText, ShieldCheck, ScrollText, Contact, UserRound, KanbanSquare, Megaphone, Workflow, MessagesSquare, BarChart3, Star } from 'lucide-react';
import type { Permission } from '@entours/shared/constants';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Basta con uno de estos permisos para ver el módulo. */
  perms: Permission[];
}

/** Menú del panel. Cada usuario ve solo los módulos que su rol permite. */
export const NAV: NavItem[] = [
  { to: '/admin', label: 'Resumen', icon: LayoutDashboard, perms: ['dashboard.view'] },
  { to: '/admin/reservas', label: 'Reservas', icon: Ticket, perms: ['bookings.read'] },
  { to: '/admin/clientes', label: 'Clientes', icon: UserRound, perms: ['customers.read'] },
  { to: '/admin/crm', label: 'CRM', icon: KanbanSquare, perms: ['crm.read'] },
  { to: '/admin/campanas', label: 'Campañas', icon: Megaphone, perms: ['marketing.read'] },
  { to: '/admin/opiniones', label: 'Opiniones', icon: Star, perms: ['customers.read'] },
  { to: '/admin/mensajes', label: 'Mensajes', icon: MessagesSquare, perms: ['crm.read'] },
  { to: '/admin/tours', label: 'Tours', icon: Map, perms: ['tours.read'] },
  { to: '/admin/operacion', label: 'Operación', icon: Bus, perms: ['logistics.read'] },
  { to: '/admin/finanzas', label: 'Finanzas', icon: Wallet, perms: ['finance.read', 'payments.read'] },
  { to: '/admin/reportes', label: 'Reportes', icon: BarChart3, perms: ['reports.view'] },
  { to: '/admin/proveedores', label: 'Proveedores', icon: Truck, perms: ['suppliers.read'] },
  { to: '/admin/vehiculos', label: 'Vehículos', icon: Contact, perms: ['logistics.read'] },
  { to: '/admin/personal', label: 'Personal', icon: Users, perms: ['staff.read'] },
  { to: '/admin/documentos', label: 'Documentos', icon: FileText, perms: ['documents.read'] },
  { to: '/admin/automatizaciones', label: 'Automatizaciones', icon: Workflow, perms: ['automations.manage'] },
  { to: '/admin/usuarios', label: 'Usuarios', icon: ShieldCheck, perms: ['users.manage'] },
  { to: '/admin/bitacora', label: 'Bitácora', icon: ScrollText, perms: ['audit.read'] },
];
