import { config } from '../config.js';

// The catalog mirrors the supplied site's accommodation pages. Existing prototype rates
// are retained; unpriced categories are explicitly listed as "Rate on request".
const roomCatalog = [
  { roomTypeId: 'beach-casita', name: 'Beach Casita', description: 'A private thatched-roof retreat steps from the sand.', maxGuests: 2, nightlyFrom: 1200, currency: 'USD', images: ['/sites/default/files/styles/full_size_small/public/2021-02/Beach%20Casita%2C%20Amanpulo%2C%20Philippines_1.webp?itok=I7zLNQuO', '/sites/default/files/styles/full_size_small/public/2021-02/Beach%20Casita%2C%20Amanpulo%2C%20Philippines_2.webp?itok=mV2qas4u'] },
  { roomTypeId: 'beach-pool-casita', name: 'Beach Pool Casita', description: 'A spacious island hideaway with a private pool.', maxGuests: 2, nightlyFrom: 1500, currency: 'USD', images: ['/sites/default/files/styles/full_size_small/public/2022-04/Amanpulo%20Beach%20Pool%20Casita.webp?itok=POpPC2BL'] },
  { roomTypeId: 'deluxe-hillside-casita', name: 'Deluxe Hillside Casita', description: 'A hillside casita set among the island greenery.', maxGuests: 2, nightlyFrom: null, currency: 'USD', images: [] },
  { roomTypeId: 'grand-beach-pool-casita', name: 'Grand Beach Pool Casita', description: 'A generous beachfront casita with a private pool.', maxGuests: 2, nightlyFrom: null, currency: 'USD', images: [] },
  { roomTypeId: 'hillside-casita', name: 'Hillside Casita', description: 'A secluded casita nestled on the island hillside.', maxGuests: 2, nightlyFrom: null, currency: 'USD', images: [] },
  { roomTypeId: 'treetop-casita', name: 'Treetop Casita', description: 'An elevated island retreat among the treetops.', maxGuests: 2, nightlyFrom: null, currency: 'USD', images: [] },
  { roomTypeId: 'treetop-pool-casita', name: 'Treetop Pool Casita', description: 'An elevated casita framed by tropical canopy and sea air.', maxGuests: 2, nightlyFrom: 1400, currency: 'USD', images: ['/sites/default/files/styles/full_size_small/public/2022-04/Amanpulo%20Treetop%20Pool%20Casita.webp'] },
  { roomTypeId: 'one-bedroom-villa', name: 'One-Bedroom Villa', description: 'A secluded villa for slow island mornings and private dining.', maxGuests: 2, nightlyFrom: 2600, currency: 'USD', images: ['/sites/default/files/styles/full_size_small/public/2021-02/One-Bedroom%20Villa%2C%20Amanpulo%2C%20Philippines.webp'] },
  { roomTypeId: 'two-bedroom-villa', name: 'Two-Bedroom Villa', description: 'A private island villa for families and friends.', maxGuests: 4, nightlyFrom: null, currency: 'USD', images: [] },
  { roomTypeId: 'three-bedroom-villa', name: 'Three-Bedroom Villa', description: 'An expansive island residence for families and friends.', maxGuests: 6, nightlyFrom: 6200, currency: 'USD', images: ['/sites/default/files/styles/full_size_small/public/2021-02/Three-Bedroom%20Villa%2C%20Amanpulo%2C%20Philippines.webp'] },
  { roomTypeId: 'four-bedroom-lagoon-villa', name: 'Four-Bedroom Lagoon Villa', description: 'A four-bedroom private villa beside the lagoon.', maxGuests: 8, nightlyFrom: null, currency: 'USD', images: [] },
  { roomTypeId: 'four-bedroom-palawan-villa', name: 'Four-Bedroom Palawan Villa', description: 'A spacious four-bedroom private island residence.', maxGuests: 8, nightlyFrom: null, currency: 'USD', images: [] }
];

export function bookingProvider() {
  if (config.bookingProvider !== 'mock') {
    throw new Error(`Booking provider '${config.bookingProvider}' is not implemented. Add an approved PMS/CRS adapter before production use.`);
  }
  return {
    async availability({ checkIn, checkOut, guests }) {
      const rooms = roomCatalog.filter((room) => room.maxGuests >= guests).map((room) => ({
        ...room,
        rates: room.nightlyFrom === null
          ? [{ id: 'flexible', name: 'Rate on request', nightly: null, cancellation: 'Terms confirmed by the resort' }]
          : [{ id: 'flexible', name: 'Flexible rate', nightly: room.nightlyFrom, cancellation: 'Cancellation terms confirmed by resort' }, { id: 'advance-purchase', name: 'Advance purchase', nightly: Math.round(room.nightlyFrom * 0.9), cancellation: 'Non-refundable; subject to provider terms' }]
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
