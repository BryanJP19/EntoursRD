import type { Response } from 'express';

/**
 * CSV compatible con Excel en español: BOM UTF-8, separador coma, comillas dobles.
 * Neutraliza fórmulas (=, +, -, @) para evitar inyección al abrir el archivo.
 * Los números se exportan sin formato para que la hoja pueda sumarlos.
 */
export function csvCell(v: unknown) {
  if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v * 100) / 100) : '';
  let s = v == null ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function toCsv(header: string[], rows: unknown[][]) {
  return '﻿' + [header.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\r\n');
}

export function sendCsv(res: Response, filename: string, header: string[], rows: unknown[][]) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename.replace(/[^a-z0-9._-]/gi, '-')}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(toCsv(header, rows));
}
