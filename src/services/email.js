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

function normalizeAttachment(attachment) {
  if (!attachment) return null;

  const filename = attachment.filename || attachment.originalname || 'receipt';
  const contentType = attachment.mimetype || attachment.contentType || undefined;

  let buffer = null;
  if (attachment.content && Buffer.isBuffer(attachment.content)) {
    buffer = attachment.content;
  } else if (attachment.content instanceof Uint8Array || Array.isArray(attachment.content)) {
    buffer = Buffer.from(attachment.content);
  } else if (typeof attachment.base64 === 'string' && attachment.base64.trim()) {
    buffer = Buffer.from(attachment.base64.trim(), 'base64');
  }

  if (!buffer || buffer.length === 0) {
    return null;
  }

  return {
    filename,
    contentType,
    buffer,
    base64: buffer.toString('base64')
  };
}

async function deliver({ to, replyTo, subject, text, attachment }) {
  const cleanTo = typeof to === 'string' ? to.trim() : '';
  if (!isValidEmail(cleanTo)) {
    throw new Error(`Invalid recipient email: "${to}"`);
  }

  const normalizedAttachment = normalizeAttachment(attachment);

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
      ...(normalizedAttachment
        ? {
            attachments: [
              {
                filename: normalizedAttachment.filename,
                content: normalizedAttachment.base64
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
      ...(normalizedAttachment
        ? {
            attachments: [
              {
                filename: normalizedAttachment.filename,
                content: normalizedAttachment.buffer,
                ...(normalizedAttachment.contentType ? { contentType: normalizedAttachment.contentType } : {})
              }
            ]
          }
        : {})
    });
    return { delivered: true, mode: 'smtp' };
  }

  console.log('[email:development-only]', {
    to: cleanTo,
    subject,
    text,
    attachment: normalizedAttachment ? normalizedAttachment.filename : null
  });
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
  const normalized = normalizeAttachment(file);
  const sizeLabel =
    typeof file?.size === 'number'
      ? `${(file.size / 1024).toFixed(1)} KB`
      : normalized
        ? `${(normalized.buffer.length / 1024).toFixed(1)} KB`
        : 'Not provided';

  const receiptLines = normalized
    ? [
        `Receipt file: ${normalized.filename}`,
        `File type: ${normalized.contentType || 'Not provided'}`,
        `File size: ${sizeLabel}`
      ]
    : ['Receipt file: None attached'];

  const adminText = [
    `Payment receipt uploaded for reservation request ${reservationId}.`,
    `Guest: ${guestName || 'Not provided'}`,
    `Guest email: ${guestEmail || 'Not provided'}`,
    `Transfer reference: ${paymentReference || 'Not provided'}`,
    ...receiptLines,
    '',
    normalized
      ? 'The receipt file is attached. Please verify the transfer and update the reservation manually or through the provider dashboard.'
      : 'No valid file buffer was attached. Please check the upload payload and verify the transfer manually.'
  ].join('\n');

  const admin = await deliver({
    to: recipient,
    replyTo: guestEmail,
    subject,
    text: adminText,
    attachment: file
  });

  if (isValidEmail(guestEmail)) {
    try {
      await deliver({
        to: guestEmail.trim(),
        subject: `Payment receipt received: ${reservationId}`,
        text: [
          `We received your payment receipt for reservation request ${reservationId}.`,
          `Transfer reference: ${paymentReference || 'Not provided'}`,
          ...receiptLines,
          '',
          'This confirms receipt of the file only; the resort must still verify the transfer and reservation.'
        ].join('\n')
      });
    } catch (guestEmailError) {
      console.error('Guest payment proof notification error:', guestEmailError);
    }
  }

  return { delivered: admin.delivered, mode: admin.mode };
}