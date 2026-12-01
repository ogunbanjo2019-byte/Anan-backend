import { createClient } from '@supabase/supabase-js';
import { config } from './config.js';

// Server-only client: service-role credentials must never be exposed to the browser.
const supabase = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false }
});

async function unwrap(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

export async function insertEnquiry(enquiry) {
  return unwrap(supabase.from('enquiries').insert({
    id: enquiry.id,
    name: enquiry.name,
    email: enquiry.email,
    phone: enquiry.phone || null,
    country: enquiry.country || null,
    enquiry_type: enquiry.enquiryType,
    check_in: enquiry.checkIn || null,
    check_out: enquiry.checkOut || null,
    guests: enquiry.guests || null,
    message: enquiry.message,
    consent: Boolean(enquiry.consent),
    created_at: enquiry.createdAt
  }).select().single());
}

export async function getRoomReservationCounts({ checkIn, checkOut }) {
  return unwrap(supabase.rpc('amanpulo_room_reservation_counts', {
    p_check_in: checkIn,
    p_check_out: checkOut
  }));
}

/** Reserves capacity atomically inside a Supabase database function. Null means full. */
export async function insertReservationWithCapacity(reservation, capacity) {
  if (!Number.isInteger(capacity) || capacity < 1) throw new Error('Inventory capacity must be a positive integer');
  return unwrap(supabase.rpc('amanpulo_insert_reservation_with_capacity', {
    p_reservation: reservation,
    p_capacity: capacity
  }));
}

export async function insertReservation(reservation) {
  return unwrap(supabase.from('reservations').insert({
    id: reservation.id,
    provider_id: reservation.providerId || null,
    status: reservation.status,
    payload: reservation.payload,
    created_at: reservation.createdAt,
    updated_at: reservation.updatedAt
  }).select().single());
}

export async function updateReservation(id, patch) {
  let mergedPayload;
  if (patch.payload) {
    const current = await unwrap(supabase.from('reservations').select('payload').eq('id', id).maybeSingle());
    if (!current) throw new Error('Reservation hold not found');
    mergedPayload = { ...(current.payload || {}), ...patch.payload };
  }
  const changes = { updated_at: patch.updatedAt };
  if (patch.providerId) changes.provider_id = patch.providerId;
  if (patch.status) changes.status = patch.status;
  if (mergedPayload) changes.payload = mergedPayload;
  const updated = await unwrap(supabase.from('reservations').update(changes).eq('id', id).select().maybeSingle());
  if (!updated) throw new Error('Reservation hold not found');
  return updated;
}

export async function insertWebhook(event) {
  await unwrap(supabase.from('webhook_events').upsert({
    id: event.id,
    event_type: event.eventType || null,
    payload: event.payload,
    received_at: event.receivedAt
  }, { onConflict: 'id', ignoreDuplicates: true }));
}

export async function closeStorage() {
  // Supabase JS uses fetch; no persistent local database connection needs closing.
}
