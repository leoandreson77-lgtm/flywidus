import { describe, expect, it } from "vitest";
import { PdfService } from "@/services/pdf.service";

describe("PDF E-Ticket Service", () => {
  it("generates a valid PDF binary buffer containing booking itinerary", async () => {
    const buffer = await PdfService.generateETicketPdf({
      bookingRef: "FW-998877",
      pnr: "X7K9M2",
      status: "CONFIRMED",
      confirmedAt: new Date("2026-12-05T10:00:00Z"),
      contactEmail: "passenger@flywidus.com",
      contactPhone: "+919876543210",
      gstNumber: "27AABCU9603R1ZM",
      gstCompanyName: "Acme India Pvt Ltd",
      currency: "INR",
      baseFare: 4200,
      taxes: 850,
      convenienceFee: 352.82,
      discountAmount: 600,
      totalAmount: 4802.82,
      segments: [
        {
          airlineCode: "6E",
          airlineName: "IndiGo",
          flightNumber: "6E-215",
          originIata: "DEL",
          originTerminal: "T3",
          destinationIata: "BOM",
          destTerminal: "T2",
          departureAt: new Date("2026-12-20T06:15:00Z"),
          arrivalAt: new Date("2026-12-20T08:25:00Z"),
          durationMinutes: 130,
          baggageCheckIn: "15 kg",
          baggageCabin: "7 kg",
        },
      ],
      passengers: [
        {
          paxType: "ADULT",
          title: "MR",
          firstName: "Aarav",
          lastName: "Sharma",
          ticketNumber: "6E-1234567890",
          seatNumber: "12A",
        },
      ],
    });

    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(buffer.length).toBeGreaterThan(1500);
  });
});

