import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import { format } from "date-fns";
import { SUPPORT_EMAIL, SUPPORT_PHONE } from "@/config/constants";
import { formatCurrency, formatDuration } from "@/lib/utils";

export interface ETicketPdfInput {
  bookingRef: string;
  pnr: string;
  status: string;
  confirmedAt?: Date | null;
  contactEmail: string;
  contactPhone: string;
  gstNumber?: string | null;
  gstCompanyName?: string | null;
  currency: string;
  baseFare: number;
  taxes: number;
  convenienceFee: number;
  discountAmount: number;
  totalAmount: number;
  segments: Array<{
    airlineCode: string;
    airlineName: string;
    flightNumber: string;
    originIata: string;
    originTerminal?: string | null;
    destinationIata: string;
    destTerminal?: string | null;
    departureAt: Date;
    arrivalAt: Date;
    durationMinutes: number;
    baggageCheckIn?: string | null;
    baggageCabin?: string | null;
  }>;
  passengers: Array<{
    paxType: string;
    title: string;
    firstName: string;
    lastName: string;
    ticketNumber?: string | null;
    seatNumber?: string | null;
  }>;
}

export const PdfService = {
  async generateETicketPdf(data: ETicketPdfInput): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ margin: 40, size: "A4" });
      const chunks: Buffer[] = [];

      doc.on("data", (chunk: Buffer) => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      // Header Banner
      doc.rect(0, 0, doc.page.width, 86).fill("#0A1931");
      const logoPath = path.join(process.cwd(), "public", "flywidus-logo.png");
      if (fs.existsSync(logoPath)) {
        doc.roundedRect(38, 16, 126, 36, 5).fill("#FFFFFF");
        doc.image(logoPath, 44, 20, {
          fit: [114, 28],
          align: "center",
          valign: "center",
        });
        doc
          .fillColor("#FDBA74")
          .font("Helvetica")
          .fontSize(9)
          .text("ELECTRONIC TICKET & TAX INVOICE", 40, 60);
      } else {
        doc
          .fillColor("#FFFFFF")
          .font("Helvetica-Bold")
          .fontSize(22)
          .text("FLYWIDUS", 40, 26);
        doc
          .fillColor("#FDBA74")
          .font("Helvetica")
          .fontSize(9)
          .text("ELECTRONIC TICKET & TAX INVOICE", 40, 52);
      }

      doc
        .fillColor("#FFFFFF")
        .font("Helvetica-Bold")
        .fontSize(11)
        .text(`Booking Ref: ${data.bookingRef}`, 340, 26, { align: "right" });
      doc
        .fillColor("#60A5FA")
        .fontSize(13)
        .text(`Airline PNR: ${data.pnr || "PENDING"}`, 340, 44, { align: "right" });

      doc.moveDown(3);

      // Status & Contact Strip
      doc.fillColor("#0F172A").font("Helvetica-Bold").fontSize(11).text("BOOKING SUMMARY", 40, 105);
      doc.font("Helvetica").fontSize(9.5).fillColor("#334155");
      doc.text(`Status: ${data.status}`, 40, 122);
      doc.text(
        `Issued: ${data.confirmedAt ? format(data.confirmedAt, "dd MMM yyyy, HH:mm") : format(new Date(), "dd MMM yyyy")}`,
        220,
        122
      );
      doc.text(`Contact: ${data.contactEmail} | ${data.contactPhone}`, 40, 137);
      if (data.gstNumber) {
        doc.text(
          `GSTIN: ${data.gstNumber} (${data.gstCompanyName ?? "Registered Business"})`,
          40,
          152
        );
      }

      // Flight Segments Section
      let cursorY = data.gstNumber ? 178 : 165;
      doc.fillColor("#0F172A").font("Helvetica-Bold").fontSize(11).text("FLIGHT ITINERARY", 40, cursorY);
      cursorY += 18;

      for (const seg of data.segments) {
        doc
          .roundedRect(40, cursorY, doc.page.width - 80, 62, 6)
          .lineWidth(0.8)
          .strokeColor("#CBD5E1")
          .stroke();

        doc
          .fillColor("#1D63ED")
          .font("Helvetica-Bold")
          .fontSize(10)
          .text(`${seg.airlineName} (${seg.flightNumber})`, 52, cursorY + 10);

        doc
          .fillColor("#0F172A")
          .font("Helvetica-Bold")
          .fontSize(12)
          .text(
            `${seg.originIata} ${format(seg.departureAt, "HH:mm")}  →  ${seg.destinationIata} ${format(seg.arrivalAt, "HH:mm")}`,
            52,
            cursorY + 26
          );

        doc
          .fillColor("#475569")
          .font("Helvetica")
          .fontSize(8.5)
          .text(
            `${format(seg.departureAt, "EEE, dd MMM yyyy")} | Duration: ${formatDuration(seg.durationMinutes)} | Dep Term: ${seg.originTerminal ?? "-"} | Arr Term: ${seg.destTerminal ?? "-"}`,
            52,
            cursorY + 44
          );

        doc
          .fillColor("#0F172A")
          .font("Helvetica")
          .fontSize(8.5)
          .text(
            `Check-in: ${seg.baggageCheckIn ?? "15 kg"} | Cabin: ${seg.baggageCabin ?? "7 kg"}`,
            380,
            cursorY + 12,
            { align: "right", width: 160 }
          );

        cursorY += 72;
      }

      // Passengers Table
      cursorY += 8;
      doc.fillColor("#0F172A").font("Helvetica-Bold").fontSize(11).text("PASSENGER DETAILS", 40, cursorY);
      cursorY += 16;

      doc.rect(40, cursorY, doc.page.width - 80, 22).fill("#F1F5F9");
      doc.fillColor("#334155").font("Helvetica-Bold").fontSize(9);
      doc.text("Passenger Name", 50, cursorY + 7);
      doc.text("Type", 260, cursorY + 7);
      doc.text("E-Ticket Number", 340, cursorY + 7);
      doc.text("Seat", 480, cursorY + 7);
      cursorY += 24;

      for (const pax of data.passengers) {
        doc.fillColor("#0F172A").font("Helvetica").fontSize(9.5);
        doc.text(`${pax.title} ${pax.firstName} ${pax.lastName}`.toUpperCase(), 50, cursorY + 4);
        doc.text(pax.paxType, 260, cursorY + 4);
        doc.text(pax.ticketNumber ?? "Assigned at Check-in", 340, cursorY + 4);
        doc.text(pax.seatNumber ?? "-", 480, cursorY + 4);
        cursorY += 20;
        doc.moveTo(40, cursorY).lineTo(doc.page.width - 40, cursorY).strokeColor("#E2E8F0").stroke();
      }

      // Fare Breakdown
      cursorY += 20;
      doc.fillColor("#0F172A").font("Helvetica-Bold").fontSize(11).text("PAYMENT & FARE SUMMARY", 40, cursorY);
      cursorY += 18;

      const rows: Array<[string, string]> = [
        ["Base Fare", formatCurrency(data.baseFare, data.currency)],
        ["Airline Taxes & Surcharges", formatCurrency(data.taxes, data.currency)],
        ["Convenience Fee (incl. GST)", formatCurrency(data.convenienceFee, data.currency)],
        ["Promotional Discount", `-${formatCurrency(data.discountAmount, data.currency)}`],
      ];

      doc.font("Helvetica").fontSize(9.5).fillColor("#334155");
      for (const [label, val] of rows) {
        doc.text(label, 50, cursorY);
        doc.text(val, 400, cursorY, { align: "right", width: 140 });
        cursorY += 16;
      }

      doc.moveTo(40, cursorY + 2).lineTo(doc.page.width - 40, cursorY + 2).strokeColor("#94A3B8").stroke();
      cursorY += 10;
      doc.font("Helvetica-Bold").fontSize(11).fillColor("#0A1931");
      doc.text("Total Paid", 50, cursorY);
      doc.text(formatCurrency(data.totalAmount, data.currency), 400, cursorY, {
        align: "right",
        width: 140,
      });

      // Footer Note
      doc
        .fillColor("#64748B")
        .font("Helvetica")
        .fontSize(8)
        .text(
          `Carry valid government photo ID (or passport for international travel) and reach the airport 2 hours before domestic or 3 hours before international departure. Support: ${SUPPORT_EMAIL} | ${SUPPORT_PHONE}`,
          40,
          doc.page.height - 65,
          { width: doc.page.width - 80, align: "center" }
        );

      doc.end();
    });
  },
};

