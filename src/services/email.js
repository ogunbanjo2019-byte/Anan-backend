import nodemailer from 'nodemailer';
import { config } from '../config.js';

const isValidEmail = (value) =>
  typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

let transporter;
if (config.smtp.host && config.smtp.from && config.smtp.notificationEmail) {
  transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.password } : undefined
  });
}

function getNotificationRecipient() {
  const candidate =
    config.resend.notificationEmail ||
    config.smtp.notificationEmail ||
    'jparkislandreservation@gmail.com';
  return isValidEmail(candidate) ? candidate.trim() : 'jparkislandreservation@gmail.com';
}

async function deliver({ to, replyTo, subject, text, attachment }) {
  const cleanTo = typeof to === 'string' ? to.trim() : '';
  if (!isValidEmail(cleanTo)) {
    throw new Error(`Invalid recipient email: "${to}"`);
  }

  if (config.resend.apiKey) {
    const cleanFrom = (config.resend.from || '').trim();
    if (!isValidEmail(cleanFrom)) {
      throw new Error(`Invalid Resend sender email: "${config.resend.from}"`);
    }

    const body = {
      from: cleanFrom,
      to: [cleanTo],
      ...(isValidEmail(replyTo) ? { reply_to: replyTo.trim() } : {}),
      subject: String(subject || 'Notification'),
      text: String(text || ''),
      ...(attachment
        ? {
            attachments: [
              {
                filename: attachment.filename,
                content: attachment.content.toString('base64')
              }
            ]
          }
        : {})
    };

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.resend.apiKey.trim()}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    if (!response.ok) {
      const details = await response.text();
      throw new Error(`Resend delivery failed with status ${response.status}: ${details}`);
    }
    return { delivered: true, mode: 'resend' };
  }

  if (transporter) {
    await transporter.sendMail({
      from: config.smtp.from,
      to: cleanTo,
      ...(isValidEmail(replyTo) ? { replyTo: replyTo.trim() } : {}),
      subject,
      text,
      ...(attachment
        ? {
            attachments: [
              {
                filename: attachment.filename,
                content: attachment.content,
                contentType: attachment.mimetype
              }
            ]
          }
        : {})
    });
    return { delivered: true, mode: 'smtp' };
  }

  console.log('[email:development-only]', { to: cleanTo, subject, text });
  return { delivered: false, mode: 'log' };
}

export async function sendEnquiryNotifications(enquiry) {
  const recipient = getNotificationRecipient();
  const subject = `Amanpulo enquiry: ${enquiry.enquiryType}`;
  const text = [
    `Name: ${enquiry.name}`,
    `Email: ${enquiry.email}`,
    `Phone: ${enquiry.phone || 'Not provided'}`,
    `Country: ${enquiry.country || 'Not provided'}`,
    `Dates: ${enquiry.checkIn || 'Not provided'} to ${enquiry.checkOut || 'Not provided'}`,
    `Guests: ${enquiry.guests || 'Not provided'}`,
    '',
    enquiry.message
  ].join('\n');

  const admin = await deliver({ to: recipient, replyTo: enquiry.email, subject, text });
  let guest = { delivered: true, mode: admin.mode };
  if (isValidEmail(enquiry.email)) {
    guest = await deliver({
      to: enquiry.email.trim(),
      subject: 'We received your enquiry',
      text: `Thank you, ${enquiry.name}. Our reservations team will be in touch shortly.`
    });
  }
  return { delivered: admin.delivered && guest.delivered, mode: admin.mode };
}

export async function sendReservationNotifications(reservation) {
  const recipient = getNotificationRecipient();
  const guest = reservation.payload?.request?.guest || {};
  const name = guest.name || `${guest.firstName || ''} ${guest.lastName || ''}`.trim();
  const request = reservation.payload?.request || {};
  const subject = `Reservation request received: ${reservation.id}`;
  const text = [
    `Dear ${name || 'Guest'},`,
    '',
    'We received your stay request and it is awaiting resort verification and bank-transfer confirmation.',
    `Reference: ${reservation.id}`,
    `Dates: ${request.checkIn} to ${request.checkOut}`,
    `Guests: ${request.guests}`,
    '',
    'Please use the bank-transfer instructions shown during checkout and include your reservation reference.',
    '',
    'The resort team will confirm availability and payment status before issuing a final confirmation.'
  ].join('\n');

  const admin = await deliver({ to: recipient, replyTo: guest.email, subject, text });
  if (isValidEmail(guest.email)) {
    await deliver({ to: guest.email.trim(), subject, text });
  }
  return { delivered: admin.delivered, mode: admin.mode };
}

export async function sendPaymentProofNotifications({ reservationId, guestEmail, guestName, paymentReference, file }) {
  const recipient = getNotificationRecipient();
  const subject = `Payment receipt received: ${reservationId}`;
  const text = [
    `Payment receipt uploaded for reservation request ${reservationId}.`,
    `Guest: ${guestName || 'Not provided'}`,
    `Transfer reference: ${paymentReference || 'Not provided'}`,
    '',
    'The receipt file is attached. Please verify the transfer and update the reservation manually or through the provider dashboard.'
  ].join('\n');

  const admin = await deliver({ to: recipient, replyTo: guestEmail, subject, text, attachment: file });
  if (isValidEmail(guestEmail)) {
    await deliver({
      to: guestEmail.trim(),
      subject: `Payment receipt received: ${reservationId}`,
      text: `We received your payment receipt for reservation request ${reservationId}. This confirms receipt of the file only; the resort must still verify the transfer and reservation.`
    });
  }
  return { delivered: admin.delivered, mode: admin.mode };
}