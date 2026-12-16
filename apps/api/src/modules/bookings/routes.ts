import { Router } from 'express';
import { z } from 'zod';
import { bookingCreateSchema, bookingQuoteSchema, emailSchema, waitlistSchema } from '@entours/shared';
import { formLimiter } from '../../middleware/rateLimit';
import { optionalAuth } from '../../middleware/auth';
import * as bookings from './service';

export const bookingsRouter = Router();

bookingsRouter.post('/bookings/quote', async (req, res) => {
  const input = bookingQuoteSchema.parse(req.body);
  res.json(await bookings.quote(input));
});

bookingsRouter.post('/bookings', formLimiter, optionalAuth, async (req, res) => {
  const input = bookingCreateSchema.parse(req.body);
  const { booking, created } = await bookings.createBooking(req, input);
  res.status(created ? 201 : 200).json({ booking: bookings.presentBooking(booking) });
});

/** Consulta pública: requiere código + correo para no exponer reservas ajenas. */
bookingsRouter.post('/bookings/lookup', formLimiter, async (req, res) => {
  const { code, email } = z.object({ code: z.string().trim().toUpperCase().regex(/^ENT-[A-Z0-9]{6}$/, 'Código inválido.'), email: emailSchema }).parse(req.body);
  res.json({ booking: bookings.presentBooking(await bookings.lookupBooking(code, email)) });
});

bookingsRouter.post('/waitlist', formLimiter, async (req, res) => {
  const input = waitlistSchema.parse(req.body);
  await bookings.joinWaitlist(input);
  res.status(201).json({ message: 'Te avisaremos si se libera un cupo.' });
});
