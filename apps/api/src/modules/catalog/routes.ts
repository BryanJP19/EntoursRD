import { Router } from 'express';
import { z } from 'zod';
import { tourFiltersSchema } from '@entours/shared';
import * as catalog from './service';

export const catalogRouter = Router();

catalogRouter.get('/tours', async (req, res) => {
  const filters = tourFiltersSchema.parse(req.query);
  res.json({ items: await catalog.listTours(filters as Parameters<typeof catalog.listTours>[0]) });
});

catalogRouter.get('/tours/:slug', async (req, res) => {
  const slug = z.string().max(120).parse(req.params.slug);
  res.json(await catalog.getTour(slug));
});

catalogRouter.get('/destinations', async (_req, res) => {
  res.json({ items: await catalog.listDestinations() });
});

catalogRouter.get('/tour-dates/upcoming', async (req, res) => {
  const limit = z.coerce.number().int().min(1).max(24).default(6).parse(req.query.limit);
  res.json({ items: await catalog.upcomingDates(limit) });
});

catalogRouter.get('/reviews/featured', async (req, res) => {
  const limit = z.coerce.number().int().min(1).max(12).default(6).parse(req.query.limit);
  res.json({ items: await catalog.featuredReviews(limit) });
});
