import 'dotenv/config';

const toBool = (value, fallback = false) => {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
};

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4000),
  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  frontendOrigin: process.env.FRONTEND_ORIGIN || 'http://localhost:3000',
  bookingProvider: process.env.BOOKING_PROVIDER || 'mock',
  unitsPerRoomType: Number(process.env.ROOM_UNITS_PER_TYPE || 2),
  inventoryAdminToken: process.env.INVENTORY_ADMIN_TOKEN || '',
  paymentMethod: process.env.PAYMENT_METHOD || 'manual_bank_transfer',
  bankTransfer: {
    bankName: process.env.BANK_TRANSFER_BANK_NAME || 'BPI (Bank of the Philippine Islands)',
    accountName: process.env.BANK_TRANSFER_ACCOUNT_NAME || 'Amanpulo Resort',
    accountNumber: process.env.BANK_TRANSFER_ACCOUNT_NUMBER || '4076875488',
    branch: process.env.BANK_TRANSFER_BRANCH || '',
    instructions: process.env.BANK_TRANSFER_INSTRUCTIONS || 'Use your reservation reference as the transfer description.'
  },
  resend: {
    apiKey: process.env.RESEND_API_KEY || '',
    from: process.env.RESEND_FROM || process.env.MAIL_FROM || 'reservations@amanpu.com',
    notificationEmail: process.env.NOTIFICATION_EMAIL || process.env.CONTACT_NOTIFICATION_EMAIL || 'jparkislandreservation@gmail.com'
  },
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    secure: toBool(process.env.SMTP_SECURE),
    user: process.env.SMTP_USER || '',
    password: process.env.SMTP_PASSWORD || '',
    from: process.env.MAIL_FROM || 'reservations@amanpu.com',
    notificationEmail: process.env.NOTIFICATION_EMAIL || process.env.CONTACT_NOTIFICATION_EMAIL || 'jparkislandreservation@gmail.com'
  }
};

if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) throw new Error('PORT must be an integer between 1 and 65535');
if (!Number.isInteger(config.unitsPerRoomType) || config.unitsPerRoomType < 1 || config.unitsPerRoomType > 100) throw new Error('ROOM_UNITS_PER_TYPE must be an integer between 1 and 100');
if (!config.supabaseUrl || !config.supabaseServiceRoleKey) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required');