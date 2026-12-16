import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { expenseInputSchema, otherIncomeInputSchema, periodSchema, supplierInvoiceInputSchema, supplierPaymentInputSchema, toCents, fromCents, voidSchema } from '@entours/shared';
import { prisma } from '../../db';
import { requirePermission } from '../../middleware/auth';
import { serialize } from '../../lib/serialize';
import { audit } from '../../lib/audit';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { listQuery } from './crud';
import { isoDay } from './metrics';

/**
 * Finanzas internas. Convenciones:
 * - Solo los pagos COMPLETED son dinero recibido; una reserva pendiente es cuenta por cobrar.
 * - Pagar una factura de proveedor registra automáticamente el gasto correspondiente,
 *   así los gastos reflejan todas las salidas de dinero sin duplicarlas.
 * - Nada se borra: los movimientos se anulan (VOIDED) con motivo en la bitácora.
 */
export const financeRouter = Router();
const read = requirePermission('finance.read');
const write = requirePermission('finance.write');

export function periodRange(q: z.infer<typeof periodSchema>) {
  const now = new Date();
  const from = q.from ? isoDay(q.from) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const to = q.to ? isoDay(q.to) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0));
  if (to < from) throw badRequest('El rango de fechas no es válido.');
  if (to.getTime() - from.getTime() > 3 * 366 * 86_400_000) throw badRequest('El rango máximo es de 3 años.');
  /** Límite superior exclusivo para columnas con hora. */
  const toExclusive = new Date(to.getTime() + 86_400_000);
  return { from, to, toExclusive };
}

const listFilters = listQuery.merge(periodSchema).extend({ status: z.enum(['ACTIVE', 'VOIDED']).optional() });

financeRouter.get('/expense-categories', requirePermission('finance.read', 'logistics.read'), async (_req, res) => {
  res.json({ items: await prisma.expenseCategory.findMany({ orderBy: { name: 'asc' } }) });
});

// ---------- Gastos ----------
financeRouter.get('/expenses', read, async (req, res) => {
  const q = listFilters.extend({ categoryId: z.string().optional(), tourDateId: z.string().optional(), supplierId: z.string().optional() }).parse(req.query);
  const { from, to } = periodRange(q);
  const where: Prisma.ExpenseWhereInput = {
    date: { gte: from, lte: to },
    status: q.status ?? 'ACTIVE',
    ...(q.categoryId ? { categoryId: q.categoryId } : {}),
    ...(q.tourDateId ? { tourDateId: q.tourDateId } : {}),
    ...(q.supplierId ? { supplierId: q.supplierId } : {}),
    ...(q.q ? { OR: [{ description: { contains: q.q, mode: 'insensitive' } }, { responsible: { contains: q.q, mode: 'insensitive' } }] } : {}),
  };
  const [total, sum, items] = await Promise.all([
    prisma.expense.count({ where }),
    prisma.expense.aggregate({ where, _sum: { amount: true } }),
    prisma.expense.findMany({
      where,
      include: { category: true, supplier: { select: { id: true, name: true } }, vehicle: { select: { id: true, plate: true } }, tourDate: { select: { id: true, startDate: true, tour: { select: { name: true } } } } },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);
  res.json({ total, sum: Number(sum._sum.amount ?? 0), page: q.page, pageSize: q.pageSize, items: serialize(items) });
});

financeRouter.post('/expenses', write, async (req, res) => {
  const input = expenseInputSchema.parse(req.body);
  const item = await prisma.expense.create({ data: { ...input, date: isoDay(input.date) } });
  await audit(req, { action: 'create', entity: 'expense', entityId: item.id, after: item });
  res.status(201).json({ item: serialize(item) });
});

financeRouter.put('/expenses/:id', write, async (req, res) => {
  const id = String(req.params.id);
  const before = await prisma.expense.findUnique({ where: { id } });
  if (!before) throw notFound();
  if (before.status === 'VOIDED') throw conflict('VOIDED', 'Este gasto está anulado y no se puede editar.');
  const input = expenseInputSchema.parse(req.body);
  const item = await prisma.expense.update({ where: { id }, data: { ...input, date: isoDay(input.date) } });
  await audit(req, { action: 'update', entity: 'expense', entityId: id, before, after: item });
  res.json({ item: serialize(item) });
});

financeRouter.post('/expenses/:id/void', write, async (req, res) => {
  const { reason } = voidSchema.parse(req.body);
  const id = String(req.params.id);
  const before = await prisma.expense.findUnique({ where: { id } });
  if (!before) throw notFound();
  if (before.status === 'VOIDED') throw conflict('VOIDED', 'Este gasto ya estaba anulado.');
  const item = await prisma.expense.update({ where: { id }, data: { status: 'VOIDED' } });
  await audit(req, { action: 'void', entity: 'expense', entityId: id, before, after: { status: 'VOIDED', reason } });
  res.json({ item: serialize(item) });
});

// ---------- Otros ingresos ----------
financeRouter.get('/other-incomes', read, async (req, res) => {
  const q = listFilters.parse(req.query);
  const { from, to } = periodRange(q);
  const where: Prisma.OtherIncomeWhereInput = {
    date: { gte: from, lte: to },
    status: q.status ?? 'ACTIVE',
    ...(q.q ? { description: { contains: q.q, mode: 'insensitive' } } : {}),
  };
  const [total, sum, items] = await Promise.all([
    prisma.otherIncome.count({ where }),
    prisma.otherIncome.aggregate({ where, _sum: { amount: true } }),
    prisma.otherIncome.findMany({ where, orderBy: { date: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
  ]);
  res.json({ total, sum: Number(sum._sum.amount ?? 0), page: q.page, pageSize: q.pageSize, items: serialize(items) });
});

financeRouter.post('/other-incomes', write, async (req, res) => {
  const input = otherIncomeInputSchema.parse(req.body);
  const item = await prisma.otherIncome.create({ data: { ...input, date: isoDay(input.date) } });
  await audit(req, { action: 'create', entity: 'other_income', entityId: item.id, after: item });
  res.status(201).json({ item: serialize(item) });
});

financeRouter.post('/other-incomes/:id/void', write, async (req, res) => {
  const { reason } = voidSchema.parse(req.body);
  const id = String(req.params.id);
  const before = await prisma.otherIncome.findUnique({ where: { id } });
  if (!before) throw notFound();
  if (before.status === 'VOIDED') throw conflict('VOIDED', 'Este ingreso ya estaba anulado.');
  const item = await prisma.otherIncome.update({ where: { id }, data: { status: 'VOIDED' } });
  await audit(req, { action: 'void', entity: 'other_income', entityId: id, before, after: { status: 'VOIDED', reason } });
  res.json({ item: serialize(item) });
});

// ---------- Cuentas por cobrar ----------
financeRouter.get('/receivables', requirePermission('finance.read', 'payments.read'), async (req, res) => {
  const q = listQuery.parse(req.query);
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT b.id FROM bookings b JOIN tour_dates d ON d.id = b."tourDateId"
    WHERE b.status <> 'CANCELLED' AND b.total > b."amountPaid"
    ORDER BY d."startDate" ASC, b."createdAt" ASC`;
  const ids = rows.map((r) => r.id);
  const page = ids.slice((q.page - 1) * q.pageSize, q.page * q.pageSize);
  const items = await prisma.booking.findMany({
    where: { id: { in: page } },
    select: {
      id: true, code: true, status: true, total: true, amountPaid: true, createdAt: true,
      customer: { select: { firstName: true, lastName: true, phone: true, email: true } },
      tourDate: { select: { startDate: true, tour: { select: { name: true } } } },
    },
  });
  items.sort((a, b) => page.indexOf(a.id) - page.indexOf(b.id));
  const agg = await prisma.$queryRaw<{ balance: Prisma.Decimal | null }[]>`
    SELECT SUM(total - "amountPaid") AS balance FROM bookings WHERE status <> 'CANCELLED' AND total > "amountPaid"`;
  res.json({
    total: ids.length,
    sum: Number(agg[0]?.balance ?? 0),
    page: q.page,
    pageSize: q.pageSize,
    items: serialize(items.map((b) => ({ ...b, balance: fromCents(toCents(Number(b.total)) - toCents(Number(b.amountPaid))) }))),
  });
});

// ---------- Cuentas por pagar ----------
financeRouter.get('/payables', requirePermission('finance.read', 'suppliers.read'), async (req, res) => {
  const q = listQuery.extend({ status: z.enum(['PENDING', 'PARTIAL', 'PAID', 'VOIDED', 'OPEN']).default('OPEN'), supplierId: z.string().optional() }).parse(req.query);
  const where: Prisma.SupplierInvoiceWhereInput = {
    ...(q.status === 'OPEN' ? { status: { in: ['PENDING', 'PARTIAL'] } } : { status: q.status }),
    ...(q.supplierId ? { supplierId: q.supplierId } : {}),
    ...(q.q ? { OR: [{ concept: { contains: q.q, mode: 'insensitive' } }, { number: { contains: q.q, mode: 'insensitive' } }, { supplier: { name: { contains: q.q, mode: 'insensitive' } } }] } : {}),
  };
  const [total, sums, items] = await Promise.all([
    prisma.supplierInvoice.count({ where }),
    prisma.supplierInvoice.aggregate({ where, _sum: { amount: true, amountPaid: true } }),
    prisma.supplierInvoice.findMany({
      where,
      include: { supplier: { select: { id: true, name: true, type: true } }, payments: { orderBy: { paidAt: 'asc' } } },
      orderBy: [{ dueDate: 'asc' }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);
  res.json({ total, sum: Number(sums._sum.amount ?? 0) - Number(sums._sum.amountPaid ?? 0), page: q.page, pageSize: q.pageSize, items: serialize(items) });
});

financeRouter.post('/payables', requirePermission('finance.write', 'suppliers.write'), async (req, res) => {
  const input = supplierInvoiceInputSchema.parse(req.body);
  if (input.dueDate < input.issueDate) throw badRequest('El vencimiento no puede ser anterior a la emisión.');
  const item = await prisma.supplierInvoice.create({ data: { ...input, issueDate: isoDay(input.issueDate), dueDate: isoDay(input.dueDate) } });
  await audit(req, { action: 'create', entity: 'supplier_invoice', entityId: item.id, after: item });
  res.status(201).json({ item: serialize(item) });
});

financeRouter.post('/payables/:id/void', requirePermission('finance.write'), async (req, res) => {
  const { reason } = voidSchema.parse(req.body);
  const id = String(req.params.id);
  const inv = await prisma.supplierInvoice.findUnique({ where: { id } });
  if (!inv) throw notFound();
  if (Number(inv.amountPaid) > 0) throw conflict('HAS_PAYMENTS', 'La factura ya tiene pagos registrados y no se puede anular.');
  if (inv.status === 'VOIDED') throw conflict('VOIDED', 'La factura ya estaba anulada.');
  const item = await prisma.supplierInvoice.update({ where: { id }, data: { status: 'VOIDED' } });
  await audit(req, { action: 'void', entity: 'supplier_invoice', entityId: id, before: inv, after: { status: 'VOIDED', reason } });
  res.json({ item: serialize(item) });
});

const CATEGORY_BY_SUPPLIER: Record<string, string> = { TRANSPORT: 'TRANSPORT', RESTAURANT: 'FOOD', HOTEL: 'LODGING', GUIDE: 'STAFF', ACTIVITY_OPERATOR: 'TICKETS', EQUIPMENT: 'MATERIALS', OTHER: 'OTHER' };

financeRouter.post('/payables/:id/payments', requirePermission('finance.write'), async (req, res) => {
  const id = String(req.params.id);
  const input = supplierPaymentInputSchema.parse(req.body);
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM supplier_invoices WHERE id = ${id} FOR UPDATE`;
    const inv = await tx.supplierInvoice.findUnique({ where: { id }, include: { supplier: true } });
    if (!inv) throw notFound();
    if (inv.status === 'VOIDED' || inv.status === 'PAID') throw conflict('NOT_PAYABLE', 'Esta factura no admite más pagos.');
    const balance = toCents(Number(inv.amount)) - toCents(Number(inv.amountPaid));
    const amount = toCents(input.amount);
    if (amount > balance) throw badRequest(`El pago excede el saldo pendiente (${fromCents(balance)}).`);
    const paidAt = input.paidAt ? isoDay(input.paidAt) : new Date();
    const payment = await tx.supplierPayment.create({ data: { invoiceId: id, amount: input.amount, method: input.method, reference: input.reference, paidAt } });
    const newPaid = toCents(Number(inv.amountPaid)) + amount;
    await tx.supplierInvoice.update({ where: { id }, data: { amountPaid: fromCents(newPaid), status: newPaid >= toCents(Number(inv.amount)) ? 'PAID' : 'PARTIAL' } });
    const category = input.categoryId
      ? await tx.expenseCategory.findUnique({ where: { id: input.categoryId } })
      : await tx.expenseCategory.findUnique({ where: { key: CATEGORY_BY_SUPPLIER[inv.supplier.type] ?? 'OTHER' } });
    if (!category) throw badRequest('Categoría de gasto inválida.');
    await tx.expense.create({
      data: {
        categoryId: category.id,
        description: `Pago a ${inv.supplier.name}: ${inv.concept}${inv.number ? ` (factura ${inv.number})` : ''}`,
        amount: input.amount,
        date: isoDay(paidAt.toISOString().slice(0, 10)),
        responsible: `${req.user!.firstName} ${req.user!.lastName}`,
        paymentMethod: input.method,
        supplierId: inv.supplierId,
      },
    });
    await audit(req, { action: 'pay', entity: 'supplier_invoice', entityId: id, after: { amount: input.amount, method: input.method } }, tx);
    return payment;
  });
  res.status(201).json({ item: serialize(result) });
});
