import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL ||= 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'unit-test-only-not-a-real-key';

const { contactSchema, availabilityQuerySchema } = await import('../src/validation.js');
const { bookingProvider } = await import('../src/services/bookingProvider.js');

test('contact schema accepts a complete enquiry', () => {
  const result = contactSchema.safeParse({ name: 'Guest Name', email: 'guest@example.com', enquiryType: 'reservation', message: 'Please advise on availability.', consent: true, checkIn: '2027-01-10', checkOut: '2027-01-14', guests: 2 });
  assert.equal(result.success, true);
});

test('contact schema rejects missing consent and invalid date order', () => {
  const result = contactSchema.safeParse({ name: 'Guest Name', email: 'guest@example.com', enquiryType: 'reservation', message: 'Please advise on availability.', consent: false, checkIn: '2027-01-14', checkOut: '2027-01-10' });
  assert.equal(result.success, false);
});

test('availability schema validates query values', () => {
  const result = availabilityQuerySchema.safeParse({ checkIn: '2027-01-10', checkOut: '2027-01-14', guests: '2' });
  assert.equal(result.success, true);
  assert.equal(result.data.guests, 2);
});

test('mock booking provider returns rooms for guest count', async () => {
  const result = await bookingProvider().availability({ checkIn: '2027-01-10', checkOut: '2027-01-14', guests: 2 });
  assert.equal(result.provider, 'mock');
  assert.ok(result.rooms.length > 0);
});

test('mock room catalog contains only the supplied promotional accommodations', async () => {
  const result = await bookingProvider().availability({ checkIn: '2027-01-10', checkOut: '2027-01-14', guests: 1 });
  const names = result.rooms.map((room) => room.name);
  assert.equal(result.liveInventory, false);
  assert.equal(names.length, 8);
  assert.deepEqual(names, ['Treetop Casita', 'Beach Casita', 'Beach Pool Casita', 'Grand Beach Pool Casita', 'One-Bedroom Villa', 'Two-Bedroom Villa', 'Three-Bedroom Villa', 'Four-Bedroom Lagoon Villa']);
  assert.equal(result.rooms.find((room) => room.name === 'Treetop Casita').currency, 'PHP');
  assert.equal(result.rooms.find((room) => room.name === 'Treetop Casita').rates[0].nightly, 100000);
  assert.equal(result.rooms.find((room) => room.name === 'Beach Casita').rates[0].nightly, 142000);
  assert.ok(names.includes('Grand Beach Pool Casita'));
  assert.ok(names.includes('Two-Bedroom Villa'));
  assert.ok(names.includes('Four-Bedroom Lagoon Villa'));
  assert.equal(result.rooms.find((room) => room.name === 'Four-Bedroom Lagoon Villa').rates[0].nightly, 576000);
  assert.equal(result.rooms.find((room) => room.name === 'Four-Bedroom Lagoon Villa').extraPersonNightly, 16500);
});
