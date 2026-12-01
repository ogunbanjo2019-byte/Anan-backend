import { z } from 'zod';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD dates');
const email = z.string().trim().email().max(254);

export const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email,
  phone: z.string().trim().max(40).optional().default(''),
  country: z.string().trim().max(80).optional().default(''),
  enquiryType: z.enum(['reservation', 'general', 'wedding', 'dining', 'wellness', 'other']),
  checkIn: date.optional(),
  checkOut: date.optional(),
  guests: z.number().int().min(1).max(30).optional(),
  message: z.string().trim().min(10).max(5000),
  consent: z.literal(true)
}).superRefine((value, ctx) => {
  if (value.checkIn && value.checkOut && value.checkOut <= value.checkIn) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['checkOut'], message: 'Check-out must be after check-in' });
  }
});

export const availabilityQuerySchema = z.object({
  checkIn: date,
  checkOut: date,
  guests: z.coerce.number().int().min(1).max(30).default(2)
}).superRefine((value, ctx) => {
  if (value.checkOut <= value.checkIn) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['checkOut'], message: 'Check-out must be after check-in' });
});

const guestSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  firstName: z.string().trim().min(1).max(60).optional(),
  lastName: z.string().trim().min(1).max(60).optional(),
  email,
  phone: z.string().trim().max(40).optional().default(''),
  country: z.string().trim().max(80).optional().default(''),
  specialRequests: z.string().trim().max(2000).optional().default('')
}).superRefine((value, ctx) => {
  if (!value.name && (!value.firstName || !value.lastName)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['name'], message: 'Provide a guest name' });
});
export const holdSchema = z.object({
  roomTypeId: z.string().trim().min(1).max(100),
  ratePlanId: z.string().trim().min(1).max(100),
  checkIn: date,
  checkOut: date,
  guests: z.number().int().min(1).max(30),
  guest: guestSchema,
  addons: z.array(z.object({ id: z.string().trim().min(1).max(80), price: z.number().nonnegative().default(0) })).max(20).default([]),
  policyAccepted: z.literal(true),
  paymentMethod: z.enum(['manual_bank_transfer']).default('manual_bank_transfer'),
  paymentReference: z.string().trim().max(120).optional().default('')
}).superRefine((value, ctx) => {
  if (value.checkOut <= value.checkIn) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['checkOut'], message: 'Check-out must be after check-in' });
});

export const confirmSchema = z.object({
  holdId: z.string().trim().min(1).max(100),
  paymentToken: z.string().trim().min(1).max(200),
  paymentProvider: z.string().trim().min(1).max(60).default('hosted-provider')
});
