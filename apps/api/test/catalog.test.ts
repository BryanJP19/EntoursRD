import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { api, makeTour, resetDb } from './helpers';

beforeEach(resetDb);

describe('Catálogo público', () => {
  it('lista solo tours publicados y filtra por precio y disponibilidad', async () => {
    const a = await makeTour({ price: 2500, slug: 'barato' });
    await makeTour({ price: 4900, slug: 'caro' });
    const draft = await makeTour({ slug: 'borrador' });
    await prisma.tour.update({ where: { id: draft.tour.id }, data: { status: 'DRAFT' } });

    const all = await api().get('/api/tours');
    expect(all.body.items.map((t: { slug: string }) => t.slug).sort()).toEqual(['barato', 'caro']);

    const cheap = await api().get('/api/tours?maxPrice=3000');
    expect(cheap.body.items.map((t: { slug: string }) => t.slug)).toEqual(['barato']);

    await prisma.tourDate.update({ where: { id: a.date.id }, data: { seatsBooked: a.date.capacity } });
    const available = await api().get('/api/tours?available=true');
    expect(available.body.items.map((t: { slug: string }) => t.slug)).toEqual(['caro']);
  });

  it('el detalle no expone costos internos y devuelve cupos restantes', async () => {
    const { tour } = await makeTour({ capacity: 12 });
    await prisma.tourCostItem.create({ data: { tourId: tour.id, category: 'Transporte', amount: 18000 } });
    const res = await api().get(`/api/tours/${tour.slug}`);
    expect(res.status).toBe(200);
    expect(res.body.costItems).toBeUndefined();
    expect(res.body.dates[0].seatsLeft).toBe(12);
    expect(typeof res.body.priceAdult).toBe('number');
  });

  it('el formulario de contacto crea un prospecto y una oportunidad en el CRM', async () => {
    const res = await api().post('/api/contact').send({ name: 'Carla', email: 'carla@example.com', message: 'Quiero cotizar un viaje para 20 personas', consent: true });
    expect(res.status).toBe(201);
    expect(await prisma.lead.count()).toBe(1);
    expect(await prisma.salesOpportunity.count()).toBe(1);
  });

  it('genera sitemap con las excursiones', async () => {
    const { tour } = await makeTour();
    const res = await api().get('/sitemap.xml');
    expect(res.text).toContain(`/tours/${tour.slug}`);
  });
});
