import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import nodemailer from "nodemailer";
import { env } from "@/config/env";
import { NotificationService } from "@/services/notification.service";

describe("Notification & Lead Email Dispatch", () => {
  const originalEnv = { ...env };

  beforeEach(() => {
    (env as Record<string, unknown>).NODE_ENV = "development";
    (env as Record<string, unknown>).SMTP_HOST = "smtp.gmail.com";
    (env as Record<string, unknown>).SMTP_PORT = 465;
    (env as Record<string, unknown>).SMTP_USER = "leoandreson77@gmail.com";
    (env as Record<string, unknown>).SMTP_PASS = "test_app_pass";
    (env as Record<string, unknown>).EMAIL_FROM = "Flywidus Travel <leoandreson77@gmail.com>";
    (env as Record<string, unknown>).LEAD_NOTIFY_EMAIL = "leoandreson77@gmail.com";
  });

  afterEach(() => {
    Object.assign(env, originalEnv);
    vi.restoreAllMocks();
  });

  it("sends booking checkout, newsletter, support ticket, and confirmed PNR leads to owner email", async () => {
    const sendMailMock = vi.fn(async (opts: Record<string, unknown>) => ({
      messageId: "msg_1",
      opts,
    }));
    vi.spyOn(nodemailer, "createTransport").mockReturnValue({
      sendMail: sendMailMock,
    } as unknown as ReturnType<typeof nodemailer.createTransport>);

    const okBooking = await NotificationService.sendBookingLead({
      bookingRef: "FW-LEAD01",
      supplierCode: "DUFFEL",
      tripType: "ONE_WAY",
      cabinClass: "ECONOMY",
      contactEmail: "buyer@example.com",
      contactPhone: "+919876543210",
      totalAmount: 100.89,
      currency: "USD",
      itinerarySummary: "DEL→BOM",
      passengers: [{ paxType: "ADULT", title: "MR", firstName: "Aarav", lastName: "Sharma" }],
    });
    expect(okBooking).toBe(true);

    const okNewsletter = await NotificationService.sendNewsletterLead("news@example.com");
    expect(okNewsletter).toBe(true);

    const okTicket = await NotificationService.sendSupportTicketLead({
      ticketNumber: "TKT-123456",
      category: "GENERAL",
      subject: "Need meal update",
      message: "Please add vegetarian meal for DEL-BOM",
      customerEmail: "buyer@example.com",
      customerName: "Aarav Sharma",
    });
    expect(okTicket).toBe(true);

    await NotificationService.sendBookingConfirmation({
      bookingId: "bkg_1",
      bookingRef: "FW-LEAD01",
      pnr: "PNR99Z",
      email: "buyer@example.com",
      phone: "+919876543210",
      pdfBuffer: Buffer.from("%PDF-1.4\n"),
    });

    // 1 booking lead + 1 newsletter lead + 1 ticket lead + 1 customer confirmation + 1 confirmed PNR lead
    expect(sendMailMock).toHaveBeenCalledTimes(5);
    const firstMail = sendMailMock.mock.calls[0]?.[0] as { to: string; replyTo: string; subject: string };
    expect(firstMail.to).toBe("leoandreson77@gmail.com");
    expect(firstMail.replyTo).toBe("buyer@example.com");
    expect(firstMail.subject).toContain("FW-LEAD01");

    const confirmedLead = sendMailMock.mock.calls[4]?.[0] as {
      to: string;
      subject: string;
      attachments?: Array<{ filename: string }>;
    };
    expect(confirmedLead.to).toBe("leoandreson77@gmail.com");
    expect(confirmedLead.subject).toContain("PNR99Z");
    expect(confirmedLead.attachments?.[0]?.filename).toBe("Flywidus-ETicket-FW-LEAD01.pdf");
  });
});
