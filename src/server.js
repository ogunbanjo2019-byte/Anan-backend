import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { config } from './config.js';
import { insertEnquiry, insertReservation, insertReservationWithCapacity, getRoomReservationCounts, updateReservation, insertWebhook } from './db.js';
import { contactSchema, availabilityQuerySchema, holdSchema, confirmSchema } from './validation.js';
import { bookingProvider } from './services/bookingProvider.js';
import { sendEnquiryNotifications, sendReservationNotifications, sendPaymentProofNotifications } from './services/email.js';

export const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 }, fileFilter: (_req, file, cb) => cb(null, /^(image\/(jpeg|png|webp)|application\/pdf)$/.test(file.mimetype)) });
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin: config.frontendOrigin.split(',').map((item) => item.trim()), methods: ['GET', 'POST', 'OPTIONS'], allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'] }));
app.use(express.json({ limit: '100kb' }));
app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false }));

const sendError = (res, status, message, details) => res.status(status).json({ ok: false, error: message, ...(details ? { details } : {}) });
const parse = (schema, input, res) => {
  const result = schema.safeParse(input);
  if (!result.success) {
    sendError(res, 400, 'Validation failed', result.error.flatten());
    return null;
  }
  return result.data;
};

app.get(['/health', '/api/health'], (_req, res) => res.json({ ok: true, service: 'amanpulo-backend', bookingProvider: config.bookingProvider }));

app.get('/api/booking/payment-instructions', (_req, res) => res.json({
  ok: true,
  method: config.paymentMethod,
  bankTransfer: {
    bankName: config.bankTransfer.bankName,
    accountName: config.bankTransfer.accountName,
    accountNumber: config.bankTransfer.accountNumber,
    branch: config.bankTransfer.branch,
    instructions: config.bankTransfer.instructions
  }
}));

app.post('/api/contact', async (req, res, next) => {
  const payload = parse(contactSchema, req.body, res);
  if (!payload) return;
  try {
    const enquiry = { id: crypto.randomUUID(), createdAt: new Date().toISOString(), ...payload };
    const saved = await insertEnquiry(enquiry);
    let email = { mode: 'skipped' };
    try {
      email = await sendEnquiryNotifications(enquiry);
    } catch (emailError) {
      console.error('Enquiry notification error:', emailError);
    }
    res.status(201).json({ ok: true, enquiryId: saved.id, notification: email.mode });
  } catch (error) { next(error); }
});

app.get('/api/booking/availability', async (req, res, next) => {
  const query = parse(availabilityQuerySchema, req.query, res);
  if (!query) return;
  try {
    const catalog = await bookingProvider().availability(query);
    const counts = await getRoomReservationCounts(query);
    const reserved = new Map(counts.map((row) => [row.roomTypeId, Number(row.count)]));
    const rooms = catalog.rooms.map((room) => {
      const bookedUnits = reserved.get(room.roomTypeId) || 0;
      return { ...room, capacity: config.unitsPerRoomType, availableUnits: Math.max(0, config.unitsPerRoomType - bookedUnits) };
    }).filter((room) => room.availableUnits > 0);
    res.json({ ok: true, ...catalog, inventoryManaged: true, inventorySource: 'website_reservations', unitsPerRoomType: config.unitsPerRoomType, rooms });
  } catch (error) { next(error); }
});

app.post('/api/booking/hold', async (req, res, next) => {
  const payload = parse(holdSchema, req.body, res);
  if (!payload) return;
  try {
    const eligibleRooms = await bookingProvider().availability(payload);
    if (!eligibleRooms.rooms.some((room) => room.roomTypeId === payload.roomTypeId && Number(room.maxGuests) >= payload.guests)) {
      return sendError(res, 400, 'The selected room type is not available for this guest count.');
    }
    const now = new Date().toISOString();
    const reservation = {
      id: crypto.randomUUID(), providerId: null, status: 'held',
      payload: { request: payload, provider: { status: 'processing' } }, createdAt: now, updatedAt: now
    };
    const saved = await insertReservationWithCapacity(reservation, config.unitsPerRoomType);
    if (!saved) return sendError(res, 409, 'This room type is no longer available for the selected dates. Please choose another room or date range.');
    let providerResult;
    try {
      providerResult = await bookingProvider().hold(payload);
      await updateReservation(saved.id, { providerId: providerResult.providerId, status: providerResult.status, payload: { provider: providerResult }, updatedAt: new Date().toISOString() });
    } catch (error) {
      await updateReservation(saved.id, { status: 'failed', payload: { providerError: 'Reservation provider hold failed' }, updatedAt: new Date().toISOString() });
      throw error;
    }
    let notification = { mode: 'skipped' };
    try {
      notification = await sendReservationNotifications({ id: saved.id, payload: { request: payload, provider: providerResult } });
    } catch (emailError) {
      console.error('Reservation notification error:', emailError);
    }
    res.status(201).json({ ok: true, reservationId: saved.id, provider: providerResult, notification: notification.mode });
  } catch (error) { next(error); }
});

app.post('/api/booking/confirm', async (req, res, next) => {
  const payload = parse(confirmSchema, req.body, res);
  if (!payload) return;
  try {
    const providerResult = await bookingProvider().confirm(payload);
    const saved = await updateReservation(payload.holdId, { providerId: providerResult.providerId, status: providerResult.status, payload: { confirmation: providerResult }, updatedAt: new Date().toISOString() });
    res.json({ ok: true, reservation: saved, provider: providerResult });
  } catch (error) { next(error); }
});

app.post('/api/booking/payment-proof', upload.single('receipt'), async (req, res, next) => {
  try {
    if (!req.file) return sendError(res, 400, 'A JPG, PNG, WebP or PDF receipt up to 5 MB is required');
    const reservationId = String(req.body?.reservationId || '').trim();
    const email = String(req.body?.email || '').trim();
    const name = String(req.body?.name || '').trim();
    const paymentReference = String(req.body?.paymentReference || '').trim();
    if (!reservationId || !email) return sendError(res, 400, 'Reservation reference and email are required');
    await updateReservation(reservationId, { status: 'payment_proof_received', payload: { paymentProof: { filename: req.file.originalname, mimetype: req.file.mimetype, size: req.file.size, receivedAt: new Date().toISOString() } }, updatedAt: new Date().toISOString() });
    let notification = { mode: 'skipped' };
    try {
      notification = await sendPaymentProofNotifications({ reservationId, guestEmail: email, guestName: name, paymentReference, file: req.file });
    } catch (emailError) {
      console.error('Payment proof notification error:', emailError);
    }
    res.status(202).json({ ok: true, status: 'payment_proof_received', notification: notification.mode });
  } catch (error) { next(error); }
});

app.post('/api/booking/admin/reservations/:id/status', async (req, res, next) => {
  const expected = config.inventoryAdminToken;
  const supplied = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const expectedBuffer = Buffer.from(expected);
  const suppliedBuffer = Buffer.from(supplied);
  const authorized = expected && expectedBuffer.length === suppliedBuffer.length && crypto.timingSafeEqual(expectedBuffer, suppliedBuffer);
  if (!authorized) return sendError(res, 401, 'Unauthorized inventory management request');
  const status = String(req.body?.status || '').trim();
  if (!['confirmed', 'cancelled', 'rejected'].includes(status)) return sendError(res, 400, 'Status must be confirmed, cancelled or rejected');
  try {
    const reservation = await updateReservation(req.params.id, { status, updatedAt: new Date().toISOString() });
    res.json({ ok: true, reservationId: req.params.id, status: reservation.status });
  } catch (error) { next(error); }
});

app.post('/api/booking/webhook', async (req, res, next) => {
  try {
    await insertWebhook({ id: req.get('idempotency-key') || crypto.randomUUID(), eventType: req.body?.type, payload: req.body, receivedAt: new Date().toISOString() });
    res.status(202).json({ ok: true });
  } catch (error) { next(error); }
});

app.use((error, _req, res, _next) => {
  console.error(error);
  const message = config.nodeEnv === 'production' ? 'Internal server error' : error.message;
  sendError(res, 500, message);
});

if (!process.env.VERCEL && process.env.NODE_ENV !== 'test') app.listen(config.port, () => console.log(`Amanpulo backend listening on port ${config.port}`));