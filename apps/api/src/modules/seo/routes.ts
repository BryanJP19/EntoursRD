import { Router } from 'express';
import { prisma } from '../../db';
import { config } from '../../config';

export const seoRouter = Router();

const STATIC_PATHS = ['/', '/tours', '/destinos', '/nosotros', '/galeria', '/contacto', '/mi-reserva'];

/** Sitemap dinámico con todas las excursiones publicadas. */
seoRouter.get('/sitemap.xml', async (_req, res) => {
  const tours = await prisma.tour.findMany({ where: { status: 'PUBLISHED' }, select: { slug: true, updatedAt: true } });
  const base = config.PUBLIC_SITE_URL.replace(/\/$/, '');
  const urls = [
    ...STATIC_PATHS.map((p) => `<url><loc>${base}${p}</loc><changefreq>weekly</changefreq></url>`),
    ...tours.map((t) => `<url><loc>${base}/tours/${t.slug}</loc><lastmod>${t.updatedAt.toISOString().slice(0, 10)}</lastmod><changefreq>weekly</changefreq></url>`),
  ];
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`);
});
