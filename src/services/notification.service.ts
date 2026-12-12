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

export interface BookingLeadPassenger {
  paxType: string;
  title: string;
  firstName: string;
  lastName: string;
  gender?: string;
  dateOfBirth?: string;
  nationality?: string;
  passportNumber?: string;
  passportExpiry?: string;
  ancillaries?: {
    baggageName?: string;
    mealName?: string;
    seatNumber?: string;
  };
}

export interface BookingLeadSegment {
  airlineName: string;
  flightNumber: string;
  originIata: string;
  destinationIata: string;
  departureAt: string;
  arrivalAt: string;
  baggageCheckIn?: string;
  baggageCabin?: string;
}

export const NotificationService = {
  async sendBookingLead(params: {
    bookingRef: string;
    offerId?: string;
    supplierCode: string;
    tripType: string;
    cabinClass: string;
    fareFamilyName?: string;
    fareStatusNote?: string;
    isRefundable?: boolean;
    contactEmail: string;
    contactPhone: string;
    totalAmount: number;
    currency: string;
    itinerarySummary: string;
    specialRequests?: string;
    gst?: { gstin: string; companyName: string } | null;
    couponCode?: string | null;
    discountAmount?: number;
    fareBreakdown?: {
      baseFare: number;
      taxesAndFees: number;
      ancillaryTotal: number;
    };
    segments?: BookingLeadSegment[];
    passengers: BookingLeadPassenger[];
  }): Promise<boolean> {
    const formattedTotal = formatCurrency(params.totalAmount, params.currency);
    const subject = `[Flywidus Lead] ${params.bookingRef} — ${params.itinerarySummary} (${formattedTotal})`;

    const segmentLines = (params.segments ?? []).map((s, idx) => {
      const bag = [
        s.baggageCheckIn ? `Check-in: ${s.baggageCheckIn}` : "",
        s.baggageCabin ? `Cabin: ${s.baggageCabin}` : "",
      ]
        .filter(Boolean)
        .join(", ");
      return `  ${idx + 1}. ${s.airlineName} (${s.flightNumber}) | ${s.originIata} ${s.departureAt} -> ${s.destinationIata} ${s.arrivalAt}${bag ? ` [${bag}]` : ""}`;
    });

    const paxLines = params.passengers.map((p, idx) => {
      const meta = [
        p.gender ? `Gender: ${p.gender}` : "",
        p.dateOfBirth ? `DOB: ${p.dateOfBirth}` : "",
        p.nationality ? `Nat: ${p.nationality}` : "",
        p.passportNumber ? `Passport: ${p.passportNumber}` : "",
        p.passportExpiry ? `Exp: ${p.passportExpiry}` : "",
      ]
        .filter(Boolean)
        .join(" | ");
      const addOns = [
        p.ancillaries?.baggageName ? `Baggage: ${p.ancillaries.baggageName}` : "",
        p.ancillaries?.mealName ? `Meal: ${p.ancillaries.mealName}` : "",
        p.ancillaries?.seatNumber ? `Seat: ${p.ancillaries.seatNumber}` : "",
      ]
        .filter(Boolean)
        .join(" | ");
      return `  ${idx + 1}. ${p.title} ${p.firstName} ${p.lastName} (${p.paxType})${meta ? ` — ${meta}` : ""}${addOns ? ` [Add-ons: ${addOns}]` : ""}`;
    });

    const discountLine =
      params.discountAmount && params.discountAmount > 0
        ? ` - Promo ${params.couponCode ?? ""} (${formatCurrency(params.discountAmount, params.currency)})`
        : "";

    const text = [
      `New Flight Booking Lead on Flywidus`,
      `Lead Ref: ${params.bookingRef}`,
      params.offerId ? `Offer ID: ${params.offerId}` : "",
      params.fareStatusNote ? `Status Note: ${params.fareStatusNote}` : "",
      `Route: ${params.itinerarySummary}`,
      `Trip / Cabin: ${params.tripType} / ${params.cabinClass}${params.fareFamilyName ? ` / ${params.fareFamilyName}` : ""}`,
      typeof params.isRefundable === "boolean"
        ? `Fare Type: ${params.isRefundable ? "Refundable" : "Non-Refundable"}`
        : "",
      `Supplier: ${params.supplierCode}`,
      params.fareBreakdown
        ? `Fare Breakdown: Base ${formatCurrency(params.fareBreakdown.baseFare, params.currency)} + Taxes/Fees ${formatCurrency(params.fareBreakdown.taxesAndFees, params.currency)}${params.fareBreakdown.ancillaryTotal > 0 ? ` + Add-ons ${formatCurrency(params.fareBreakdown.ancillaryTotal, params.currency)}` : ""}${discountLine}`
        : "",
      `Quoted Total: ${formattedTotal} (${params.totalAmount} ${params.currency})`,
      `Customer Email: ${params.contactEmail}`,
      `Customer Phone / WhatsApp: ${params.contactPhone}`,
      params.gst ? `GST Details: ${params.gst.gstin} — ${params.gst.companyName}` : "",
      params.specialRequests ? `Special Requests: ${params.specialRequests}` : "",
      segmentLines.length > 0 ? `Flight Segments:\n${segmentLines.join("\n")}` : "",
      `Travellers (${params.passengers.length}):\n${paxLines.join("\n")}`,
    ]
      .filter(Boolean)
      .join("\n");

    const segmentsHtml =
      (params.segments?.length ?? 0) > 0
        ? `
          <h3 style="margin:18px 0 8px;font-size:14px;color:#0A1931;border-bottom:1px solid #e2e8f0;padding-bottom:6px">Flight Itinerary</h3>
          <table style="width:100%;border-collapse:collapse;font-size:13px">
            <thead>
              <tr style="background:#f8fafc;text-align:left;color:#475569">
                <th style="padding:8px;border:1px solid #e2e8f0">Flight</th>
                <th style="padding:8px;border:1px solid #e2e8f0">Sector & Timing</th>
                <th style="padding:8px;border:1px solid #e2e8f0">Baggage</th>
              </tr>
            </thead>
            <tbody>
              ${(params.segments ?? [])
                .map(
                  (s) => `
                <tr>
                  <td style="padding:8px;border:1px solid #e2e8f0"><strong>${escapeHtml(s.airlineName)}</strong><br/><span style="color:#64748b">${escapeHtml(s.flightNumber)}</span></td>
                  <td style="padding:8px;border:1px solid #e2e8f0"><strong>${escapeHtml(s.originIata)} → ${escapeHtml(s.destinationIata)}</strong><br/><span style="color:#475569">${escapeHtml(s.departureAt)} → ${escapeHtml(s.arrivalAt)}</span></td>
                  <td style="padding:8px;border:1px solid #e2e8f0">Check-in: ${escapeHtml(s.baggageCheckIn ?? "Included")}<br/>Cabin: ${escapeHtml(s.baggageCabin ?? "7 kg")}</td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        `
        : "";

    const passengersHtml = `
      <h3 style="margin:18px 0 8px;font-size:14px;color:#0A1931;border-bottom:1px solid #e2e8f0;padding-bottom:6px">Travellers (${params.passengers.length})</h3>
      <table style="width:100%;border-collapse:collapse;font-size:13px">
        <thead>
          <tr style="background:#f8fafc;text-align:left;color:#475569">
            <th style="padding:8px;border:1px solid #e2e8f0"># & Passenger</th>
            <th style="padding:8px;border:1px solid #e2e8f0">ID & DOB</th>
            <th style="padding:8px;border:1px solid #e2e8f0">Add-ons</th>
          </tr>
        </thead>
        <tbody>
          ${params.passengers
            .map((p, idx) => {
              const idParts = [
                p.gender ? `Gender: ${escapeHtml(p.gender)}` : "",
                p.dateOfBirth ? `DOB: ${escapeHtml(p.dateOfBirth)}` : "",
                p.nationality ? `Nat: ${escapeHtml(p.nationality)}` : "",
                p.passportNumber ? `Passport: ${escapeHtml(p.passportNumber)}` : "",
                p.passportExpiry ? `Exp: ${escapeHtml(p.passportExpiry)}` : "",
              ]
                .filter(Boolean)
                .join("<br/>");
              const addOnParts = [
                p.ancillaries?.baggageName ? `Baggage: ${escapeHtml(p.ancillaries.baggageName)}` : "",
                p.ancillaries?.mealName ? `Meal: ${escapeHtml(p.ancillaries.mealName)}` : "",
                p.ancillaries?.seatNumber ? `Seat: ${escapeHtml(p.ancillaries.seatNumber)}` : "",
              ]
                .filter(Boolean)
                .join("<br/>");
              return `
                <tr>
                  <td style="padding:8px;border:1px solid #e2e8f0"><strong>${idx + 1}. ${escapeHtml(p.title)} ${escapeHtml(p.firstName)} ${escapeHtml(p.lastName)}</strong><br/><span style="color:#64748b">${escapeHtml(p.paxType)}</span></td>
                  <td style="padding:8px;border:1px solid #e2e8f0">${idParts || "—"}</td>
                  <td style="padding:8px;border:1px solid #e2e8f0">${addOnParts || "None"}</td>
                </tr>`;
            })
            .join("")}
        </tbody>
      </table>
    `;

    const fareHtml = params.fareBreakdown
      ? `
        <div style="margin-top:16px;padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:13px">
          <div><strong>Base Fare:</strong> ${escapeHtml(formatCurrency(params.fareBreakdown.baseFare, params.currency))}</div>
          <div><strong>Taxes & Fees:</strong> ${escapeHtml(formatCurrency(params.fareBreakdown.taxesAndFees, params.currency))}</div>
          ${params.fareBreakdown.ancillaryTotal > 0 ? `<div><strong>Baggage, Meals & Seats:</strong> ${escapeHtml(formatCurrency(params.fareBreakdown.ancillaryTotal, params.currency))}</div>` : ""}
          ${params.discountAmount && params.discountAmount > 0 ? `<div style="color:#047857"><strong>Promo (${escapeHtml(params.couponCode ?? "")}):</strong> -${escapeHtml(formatCurrency(params.discountAmount, params.currency))}</div>` : ""}
          <div style="margin-top:6px;padding-top:6px;border-top:1px solid #cbd5e1;font-size:15px"><strong>Quoted Total:</strong> ${escapeHtml(formattedTotal)} (${params.totalAmount} ${escapeHtml(params.currency)})</div>
        </div>
      `
      : `<p><strong>Amount:</strong> ${escapeHtml(formattedTotal)} (${params.totalAmount} ${escapeHtml(params.currency)}) · <strong>Supplier:</strong> ${escapeHtml(params.supplierCode)}</p>`;

    const html = `
      <div style="font-family:Arial,sans-serif;max-width:680px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
        <div style="background:#0A1931;color:#fff;padding:18px 22px">
          <div style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:#fbbf24;font-weight:700">Flywidus Booking Request Lead</div>
          <h2 style="margin:4px 0 0;font-size:20px">${escapeHtml(params.itinerarySummary)} — ${escapeHtml(params.bookingRef)}</h2>
        </div>
        <div style="padding:20px 22px;font-size:14px;color:#0f172a;line-height:1.55">
          ${params.fareStatusNote ? `<p style="background:#fffbeb;border:1px solid #fde68a;color:#92400e;padding:10px 12px;border-radius:8px;font-size:13px;margin-top:0"><strong>Offer Status:</strong> ${escapeHtml(params.fareStatusNote)}</p>` : ""}
          <p><strong>Customer Email:</strong> <a href="mailto:${escapeHtml(params.contactEmail)}">${escapeHtml(params.contactEmail)}</a><br/>
          <strong>Customer Phone / WhatsApp:</strong> <a href="tel:${escapeHtml(params.contactPhone)}">${escapeHtml(params.contactPhone)}</a></p>
          <p><strong>Trip / Cabin:</strong> ${escapeHtml(params.tripType)} · ${escapeHtml(params.cabinClass)}${params.fareFamilyName ? ` · ${escapeHtml(params.fareFamilyName)}` : ""}${typeof params.isRefundable === "boolean" ? ` · ${params.isRefundable ? "Refundable" : "Non-Refundable"}` : ""}<br/>
          <strong>Supplier:</strong> ${escapeHtml(params.supplierCode)}${params.offerId ? ` · <strong>Offer ID:</strong> <code>${escapeHtml(params.offerId)}</code>` : ""}</p>
          ${params.gst ? `<p><strong>GST Invoice Requested:</strong> ${escapeHtml(params.gst.gstin)} — ${escapeHtml(params.gst.companyName)}</p>` : ""}
          ${params.specialRequests ? `<p style="background:#eff6ff;border:1px solid #bfdbfe;padding:10px 12px;border-radius:8px"><strong>Special Requests:</strong> ${escapeHtml(params.specialRequests)}</p>` : ""}
          ${segmentsHtml}
          ${passengersHtml}
          ${fareHtml}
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

