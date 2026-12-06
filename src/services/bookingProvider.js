import { config } from '../config.js';

// Promotional catalog supplied by the resort: only these accommodations and rates are bookable.
// nightlyFrom is the original price; the frontend displays the 50% promotional price.
export const EXTRA_PERSON_NIGHTLY = 16500;
const roomCatalog = [
  { roomTypeId: 'treetop-casita', name: 'Treetop Casita', description: 'An elevated island retreat among the treetops.', maxGuests: 2, nightlyFrom: 100000, currency: 'PHP', images: ['/amanpulo-room-photos/treetop-casita.webp'] },
  { roomTypeId: 'beach-casita', name: 'Beach Casita', description: 'A beachfront casita steps from the sand.', maxGuests: 3, nightlyFrom: 142000, currency: 'PHP', images: ['/amanpulo-room-photos/beach-casita.webp'] },
  { roomTypeId: 'beach-pool-casita', name: 'Beach Pool Casita', description: 'A beachfront casita with a private plunge pool.', maxGuests: 3, nightlyFrom: 162000, currency: 'PHP', images: ['/amanpulo-room-photos/beach-pool-casita.webp'] },
  { roomTypeId: 'grand-beach-pool-casita', name: 'Grand Beach Pool Casita', description: 'A generous beachfront casita with a private pool.', maxGuests: 4, nightlyFrom: 210000, currency: 'PHP', images: ['/amanpulo-room-photos/grand-beach-pool-casita.webp'] },
  { roomTypeId: 'one-bedroom-villa', name: 'One-Bedroom Villa', description: 'A secluded private island villa.', maxGuests: 3, nightlyFrom: 208000, currency: 'PHP', images: ['/amanpulo-room-photos/one-bedroom-villa.webp'] },
  { roomTypeId: 'two-bedroom-villa', name: 'Two-Bedroom Villa', description: 'A private villa with pool and butler service.', maxGuests: 6, nightlyFrom: 316000, currency: 'PHP', images: ['/amanpulo-room-photos/two-bedroom-villa.webp'] },
  { roomTypeId: 'three-bedroom-villa', name: 'Three-Bedroom Villa', description: 'An expansive private island villa.', maxGuests: 9, nightlyFrom: 424000, currency: 'PHP', images: ['/amanpulo-room-photos/three-bedroom-villa.webp'] },
  { roomTypeId: 'four-bedroom-lagoon-villa', name: 'Four-Bedroom Lagoon Villa', description: 'A spacious private villa beside the lagoon.', maxGuests: 12, nightlyFrom: 576000, currency: 'PHP', images: ['/amanpulo-room-photos/four-bedroom-lagoon-villa.webp'] }
];

export function bookingProvider() {
  if (config.bookingProvider !== 'mock') {
    throw new Error(`Booking provider '${config.bookingProvider}' is not implemented. Add an approved PMS/CRS adapter before production use.`);
  }
  return {
    async availability({ checkIn, checkOut, guests }) {
      const rooms = roomCatalog.filter((room) => room.maxGuests >= guests).map((room) => ({
        ...room,
        rates: [{ id: 'promo-50-off', name: '50% OFF promotional rate', nightly: room.nightlyFrom, cancellation: 'Terms confirmed by the resort' }],
        extraPersonNightly: EXTRA_PERSON_NIGHTLY,
        packageInclusions: ['Daily breakfast, lunch & dinner', 'Roundtrip charter flights', 'Wi-Fi', 'Welcome drinks upon arrival', 'Access to infinity pool & beach loungers', 'Complimentary coffee, tea & drinking water']
      }));
      return { provider: 'mock', liveInventory: false, checkIn, checkOut, guests, rooms };
    },
    async hold(payload) {
      return { providerId: `mock_hold_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, status: 'held', expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(), payload };
    },
    async confirm({ holdId, paymentToken, paymentProvider }) {
      return { providerId: `mock_reservation_${Date.now()}`, status: 'pending_provider_confirmation', holdId, paymentProvider, paymentToken: paymentToken.slice(0, 12) + '…' };
    }
  };
}
