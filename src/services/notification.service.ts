import nodemailer from "nodemailer";
import { env } from "@/config/env";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { formatCurrency } from "@/lib/utils";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getLeadRecipients(): string | null {
  const configured = env.LEAD_NOTIFY_EMAIL?.trim();
  if (configured) return configured;
  if (env.SMTP_USER && env.SMTP_USER.includes("@")) return env.SMTP_USER.trim();
  return null;
}

function createSmtpTransporter() {
  if (!env.SMTP_HOST || !env.SMTP_PASS || !env.SMTP_USER) return null;
  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
  });
}

async function sendLeadMail(params: {
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  attachments?: Array<{ filename: string; content: Buffer }>;
  context: Record<string, unknown>;
}): Promise<boolean> {
  const recipient = getLeadRecipients();
  if (!recipient) {
    logger.info({ ...params.context, subject: params.subject }, "Lead email skipped (no recipient)");
    return false;
  }

  if (env.NODE_ENV === "test") {
    logger.info({ ...params.context, to: recipient, subject: params.subject }, "Lead email logged (test)");
    return true;
  }

  const transporter = createSmtpTransporter();
  if (!transporter) {
    logger.info({ ...params.context, to: recipient, subject: params.subject }, "Lead email (dev log)");
    return false;
  }

  try {
    await transporter.sendMail({
      from: env.EMAIL_FROM,
      to: recipient,
      replyTo: params.replyTo,
      subject: params.subject,
      text: params.text,
      html: params.html,
      attachments: params.attachments,
    });
    logger.info({ ...params.context, to: recipient }, "Lead email dispatched");
    return true;
  } catch (err) {
    logger.error({ err, ...params.context }, "Failed to dispatch lead email");
    return false;
  }
}

export const NotificationService = {
  async sendBookingLead(params: {
    bookingRef: string;
    supplierCode: string;
    tripType: string;
    cabinClass: string;
    contactEmail: string;
    contactPhone: string;
    totalAmount: number;
    currency: string;
    itinerarySummary: string;
    passengers: Array<{ paxType: string; title: string; firstName: string; lastName: string }>;
  }): Promise<boolean> {
    const paxNames = params.passengers
      .map((p) => `${p.title} ${p.firstName} ${p.lastName} (${p.paxType})`)
      .join(", ");
    const formattedTotal = formatCurrency(params.totalAmount, params.currency);
    const subject = `[Flywidus Lead] Checkout ${params.bookingRef} — ${params.itinerarySummary} (${formattedTotal})`;
    const text = [
      `New Flight Checkout Lead on Flywidus`,
      `Booking Ref: ${params.bookingRef}`,
      `Route: ${params.itinerarySummary}`,
      `Trip / Cabin: ${params.tripType} / ${params.cabinClass}`,
      `Supplier: ${params.supplierCode}`,
      `Estimated Total: ${formattedTotal} (${params.totalAmount} ${params.currency})`,
      `Customer Email: ${params.contactEmail}`,
      `Customer Phone: ${params.contactPhone}`,
      `Travellers (${params.passengers.length}): ${paxNames}`,
    ].join("\n");

    const html = `
      <div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
        <div style="background:#0A1931;color:#fff;padding:16px 20px">
          <h2 style="margin:0;font-size:18px">New Flight Checkout Lead — ${escapeHtml(params.bookingRef)}</h2>
        </div>
        <div style="padding:20px;font-size:14px;color:#0f172a;line-height:1.6">
          <p><strong>Route:</strong> ${escapeHtml(params.itinerarySummary)} (${escapeHtml(params.tripType)} · ${escapeHtml(params.cabinClass)})</p>
          <p><strong>Amount:</strong> ${escapeHtml(formattedTotal)} (${params.totalAmount} ${escapeHtml(params.currency)}) · <strong>Supplier:</strong> ${escapeHtml(params.supplierCode)}</p>
          <p><strong>Customer Email:</strong> <a href="mailto:${escapeHtml(params.contactEmail)}">${escapeHtml(params.contactEmail)}</a></p>
          <p><strong>Customer Phone:</strong> <a href="tel:${escapeHtml(params.contactPhone)}">${escapeHtml(params.contactPhone)}</a></p>
          <p><strong>Travellers (${params.passengers.length}):</strong> ${escapeHtml(paxNames)}</p>
        </div>
      </div>
    `;

    return sendLeadMail({
      subject,
      text,
      html,
      replyTo: params.contactEmail,
      context: { template: "BOOKING_LEAD", bookingRef: params.bookingRef },
    });
  },

  async sendNewsletterLead(email: string): Promise<boolean> {
    const subject = `[Flywidus Lead] Newsletter Subscriber — ${email}`;
    const text = `New newsletter subscriber on Flywidus:\nEmail: ${email}`;
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;padding:20px">
        <h3 style="margin-top:0;color:#0A1931">New Newsletter Subscriber</h3>
        <p><strong>Email:</strong> <a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a></p>
      </div>
    `;
    return sendLeadMail({
      subject,
      text,
      html,
      replyTo: email,
      context: { template: "NEWSLETTER_LEAD", email },
    });
  },

  async sendSupportTicketLead(params: {
    ticketNumber: string;
    category: string;
    subject: string;
    message: string;
    customerEmail?: string | null;
    customerName?: string | null;
  }): Promise<boolean> {
    const mailSubject = `[Flywidus Lead] Support Ticket ${params.ticketNumber} (${params.category}) — ${params.subject}`;
    const text = [
      `New Support Ticket Lead on Flywidus`,
      `Ticket: ${params.ticketNumber}`,
      `Category: ${params.category}`,
      `Subject: ${params.subject}`,
      `Customer: ${params.customerName ?? "Traveller"} (${params.customerEmail ?? "No email"})`,
      `Message:\n${params.message}`,
    ].join("\n");
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
        <div style="background:#0A1931;color:#fff;padding:16px 20px">
          <h2 style="margin:0;font-size:18px">Support Lead — ${escapeHtml(params.ticketNumber)}</h2>
        </div>
        <div style="padding:20px;font-size:14px;color:#0f172a;line-height:1.6">
          <p><strong>Category:</strong> ${escapeHtml(params.category)}</p>
          <p><strong>Subject:</strong> ${escapeHtml(params.subject)}</p>
          <p><strong>Customer:</strong> ${escapeHtml(params.customerName ?? "Traveller")} (${escapeHtml(params.customerEmail ?? "N/A")})</p>
          <p style="white-space:pre-wrap;background:#f8fafc;padding:12px;border-radius:8px;border:1px solid #e2e8f0">${escapeHtml(params.message)}</p>
        </div>
      </div>
    `;
    return sendLeadMail({
      subject: mailSubject,
      text,
      html,
      replyTo: params.customerEmail ?? undefined,
      context: { template: "SUPPORT_TICKET_LEAD", ticketNumber: params.ticketNumber },
    });
  },

  async sendBookingConfirmation(params: {
    bookingId: string;
    bookingRef: string;
    pnr: string;
    userId?: string | null;
    email: string;
    phone: string;
    pdfBuffer?: Buffer;
  }): Promise<void> {
    const subject = `Flywidus Booking Confirmed — Ref ${params.bookingRef} (PNR: ${params.pnr})`;
    const textBody = `Your flight booking (${params.bookingRef}) is confirmed! Airline PNR: ${params.pnr}. Manage your trip or download your e-ticket anytime at ${env.NEXT_PUBLIC_APP_URL}/dashboard.`;

    // Customer Email Dispatch
    let emailStatus: "SENT" | "FAILED" = "SENT";
    let emailError: string | undefined;
    try {
      const transporter = env.NODE_ENV === "test" ? null : createSmtpTransporter();
      if (transporter) {
        await transporter.sendMail({
          from: env.EMAIL_FROM,
          to: params.email,
          subject,
          text: textBody,
          attachments: params.pdfBuffer
            ? [{ filename: `Flywidus-ETicket-${params.bookingRef}.pdf`, content: params.pdfBuffer }]
            : undefined,
        });
      } else {
        logger.info({ bookingRef: params.bookingRef, to: params.email, pnr: params.pnr }, "Booking confirmation email (dev log)");
      }
    } catch (err) {
      emailStatus = "FAILED";
      emailError = err instanceof Error ? err.message : "Email send failed";
      logger.error({ err, bookingRef: params.bookingRef }, "Failed to send booking confirmation email");
    }

    // Confirmed PNR Lead Alert to Owner
    await sendLeadMail({
      subject: `[Flywidus Confirmed PNR] ${params.bookingRef} — PNR ${params.pnr}`,
      text: `Booking confirmed!\nBooking Ref: ${params.bookingRef}\nAirline PNR: ${params.pnr}\nCustomer Email: ${params.email}\nCustomer Phone: ${params.phone}`,
      html: `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #d1fae5;border-radius:12px;overflow:hidden">
          <div style="background:#065f46;color:#fff;padding:16px 20px">
            <h2 style="margin:0;font-size:18px">Booking Confirmed — PNR ${escapeHtml(params.pnr)}</h2>
          </div>
          <div style="padding:20px;font-size:14px;color:#0f172a;line-height:1.6">
            <p><strong>Booking Ref:</strong> ${escapeHtml(params.bookingRef)}</p>
            <p><strong>Airline PNR:</strong> ${escapeHtml(params.pnr)}</p>
            <p><strong>Customer Email:</strong> ${escapeHtml(params.email)}</p>
            <p><strong>Customer Phone:</strong> ${escapeHtml(params.phone)}</p>
          </div>
        </div>
      `,
      replyTo: params.email,
      attachments: params.pdfBuffer
        ? [{ filename: `Flywidus-ETicket-${params.bookingRef}.pdf`, content: params.pdfBuffer }]
        : undefined,
      context: { template: "BOOKING_CONFIRMED_LEAD", bookingRef: params.bookingRef, pnr: params.pnr },
    });

    await prisma.notification
      .create({
        data: {
          userId: params.userId ?? null,
          bookingId: params.bookingId,
          channel: "EMAIL",
          template: "BOOKING_CONFIRMED",
          recipient: params.email,
          subject,
          status: emailStatus,
          errorMsg: emailError,
          sentAt: emailStatus === "SENT" ? new Date() : null,
        },
      })
      .catch(() => undefined);

    // SMS Dispatch
    let smsStatus: "SENT" | "FAILED" = "SENT";
    let smsError: string | undefined;
    try {
      if (env.SMS_PROVIDER === "msg91" && env.MSG91_AUTH_KEY) {
        await fetch("https://control.msg91.com/api/v5/flow/", {
          method: "POST",
          headers: { "Content-Type": "application/json", authkey: env.MSG91_AUTH_KEY },
          body: JSON.stringify({
            mobiles: params.phone.replace(/^\+/, ""),
            VAR1: params.bookingRef,
            VAR2: params.pnr,
          }),
        });
      } else {
        logger.info({ bookingRef: params.bookingRef, phone: params.phone, pnr: params.pnr }, "Booking confirmation SMS (dev log)");
      }
    } catch (err) {
      smsStatus = "FAILED";
      smsError = err instanceof Error ? err.message : "SMS send failed";
    }

    await prisma.notification
      .create({
        data: {
          userId: params.userId ?? null,
          bookingId: params.bookingId,
          channel: "SMS",
          template: "BOOKING_CONFIRMED_SMS",
          recipient: params.phone,
          status: smsStatus,
          errorMsg: smsError,
          sentAt: smsStatus === "SENT" ? new Date() : null,
        },
      })
      .catch(() => undefined);
  },
};

