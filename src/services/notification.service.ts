import nodemailer from "nodemailer";
import { env } from "@/config/env";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";

export const NotificationService = {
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

    // Email Dispatch
    let emailStatus: "SENT" | "FAILED" = "SENT";
    let emailError: string | undefined;
    try {
      if (env.SMTP_HOST && env.SMTP_PASS) {
        const transporter = nodemailer.createTransport({
          host: env.SMTP_HOST,
          port: env.SMTP_PORT,
          secure: env.SMTP_PORT === 465,
          auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
        });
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

