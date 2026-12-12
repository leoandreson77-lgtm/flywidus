import { env } from "@/config/env";
import type { CanonicalSegment, SupplierCode } from "@/types/flight";
import type { BookingStatus, PassengerInput } from "@/types/booking";
import type { PaymentGatewayType } from "@/types/payment";

export interface DevBookingRecord {
  id: string;
  bookingRef: string;
  idempotencyKey: string;
  userId: string | null;
  offerId: string;
  externalOfferId: string;
  supplierCode: SupplierCode;
  supplierOrderId: string | null;
  pnr: string | null;
  status: BookingStatus;
  paymentStatus: string;
  tripType: string;
  cabinClass: string;
  contactEmail: string;
  contactPhone: string;
  gstNumber: string | null;
  gstCompanyName: string | null;
  baseFare: number;
  taxes: number;
  markupAmount: number;
  convenienceFee: number;
  ancillaryAmount: number;
  discountAmount: number;
  totalAmount: number;
  expectedCommission: number;
  currency: string;
  eticketUrl: string | null;
  failureReason: string | null;
  confirmedAt: Date | null;
  createdAt: Date;
  segments: Array<{
    legIndex: number;
    segmentIndex: number;
    airlineCode: string;
    airlineName: string;
    flightNumber: string;
    originIata: string;
    originTerminal: string | null;
    destinationIata: string;
    destTerminal: string | null;
    departureAt: Date;
    arrivalAt: Date;
    durationMinutes: number;
    baggageCheckIn: string | null;
    baggageCabin: string | null;
  }>;
  passengers: Array<{
    paxType: string;
    title: string;
    firstName: string;
    lastName: string;
    gender: string;
    dateOfBirth: Date;
    nationality: string;
    ticketNumber: string | null;
    seatNumber: string | null;
    ancillariesJson?: unknown;
  }>;
  supplierRawContext?: Record<string, unknown>;
}

export interface DevPaymentRecord {
  id: string;
  bookingId: string;
  bookingRef: string;
  gateway: PaymentGatewayType;
  gatewayOrderId: string;
  gatewayPaymentId: string | null;
  amount: number;
  currency: string;
  status: string;
}

const globalForDevStore = globalThis as unknown as {
  __flywidusDevStore?: {
    bookingsByRef: Map<string, DevBookingRecord>;
    bookingsByIdem: Map<string, DevBookingRecord>;
    bookingsById: Map<string, DevBookingRecord>;
    paymentsByOrderId: Map<string, DevPaymentRecord>;
  };
};

function getStore() {
  if (env.NODE_ENV === "production") {
    throw new Error("DevBookingStore is strictly prohibited in production");
  }
  if (!globalForDevStore.__flywidusDevStore) {
    globalForDevStore.__flywidusDevStore = {
      bookingsByRef: new Map(),
      bookingsByIdem: new Map(),
      bookingsById: new Map(),
      paymentsByOrderId: new Map(),
    };
  }
  return globalForDevStore.__flywidusDevStore;
}

export function isPostgresConnectionOrSchemaError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as {
    name?: unknown;
    code?: unknown;
    message?: unknown;
    errors?: unknown[];
    cause?: unknown;
  };
  const name = typeof e.name === "string" ? e.name : "";
  const code = typeof e.code === "string" ? e.code : "";
  const msg = typeof e.message === "string" ? e.message : "";
  const lowerMsg = msg.toLowerCase();
  if (
    name === "PrismaClientInitializationError" ||
    code === "ECONNREFUSED" ||
    code === "EPERM" ||
    code === "EACCES" ||
    code === "ENOTFOUND" ||
    code === "ETIMEDOUT" ||
    code === "ECONNRESET" ||
    code === "EHOSTUNREACH" ||
    code === "P1000" ||
    code === "P1001" ||
    code === "P1002" ||
    code === "P1003" ||
    code === "P1017" ||
    code === "P2021" ||
    code === "P2022" ||
    lowerMsg.includes("econnrefused") ||
    lowerMsg.includes("eperm") ||
    lowerMsg.includes("postgresql connection") ||
    lowerMsg.includes("can't reach database server") ||
    lowerMsg.includes("connection terminated") ||
    lowerMsg.includes("timeout expired") ||
    lowerMsg.includes("does not exist in the current database")
  ) {
    return true;
  }
  if (e.cause && isPostgresConnectionOrSchemaError(e.cause)) {
    return true;
  }
  if (Array.isArray(e.errors)) {
    return e.errors.some((sub) => isPostgresConnectionOrSchemaError(sub));
  }
  return false;
}

export function isDbUnavailableError(err: unknown): boolean {
  if (env.NODE_ENV === "production") return false;
  return isPostgresConnectionOrSchemaError(err);
}

export const DevBookingStore = {
  saveBooking(record: DevBookingRecord) {
    const s = getStore();
    s.bookingsByRef.set(record.bookingRef, record);
    s.bookingsByIdem.set(record.idempotencyKey, record);
    s.bookingsById.set(record.id, record);
    return record;
  },
  getByRef(ref: string) {
    return getStore().bookingsByRef.get(ref) ?? null;
  },
  getByIdem(key: string) {
    return getStore().bookingsByIdem.get(key) ?? null;
  },
  getById(id: string) {
    return getStore().bookingsById.get(id) ?? null;
  },
  savePayment(p: DevPaymentRecord) {
    getStore().paymentsByOrderId.set(p.gatewayOrderId, p);
    return p;
  },
  getPaymentByOrderId(orderId: string) {
    return getStore().paymentsByOrderId.get(orderId) ?? null;
  },
  markPaymentFailed(orderId: string) {
    const payment = getStore().paymentsByOrderId.get(orderId);
    if (payment) {
      payment.status = "FAILED";
      const booking = getStore().bookingsById.get(payment.bookingId);
      if (booking) {
        booking.status = "PAYMENT_FAILED";
        booking.paymentStatus = "FAILED";
      }
    }
  },
  listAll() {
    return Array.from(getStore().bookingsByRef.values()).sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
    );
  },
  listByUser(userId: string) {
    return this.listAll().filter((b) => b.userId === userId);
  },
  hasSimulatedPaymentForBooking(bookingId: string) {
    for (const p of getStore().paymentsByOrderId.values()) {
      if (
        p.bookingId === bookingId &&
        p.status === "CAPTURED" &&
        (p.gatewayOrderId.startsWith("dev_ord_") ||
          p.gatewayOrderId.startsWith("sim_ord_") ||
          Boolean(p.gatewayPaymentId?.startsWith("dev_pay_")))
      ) {
        return true;
      }
    }
    return false;
  },
  buildFromInput(params: {
    id: string;
    bookingRef: string;
    idempotencyKey: string;
    userId: string | null;
    offerId: string;
    externalOfferId: string;
    supplierCode: SupplierCode;
    tripType: string;
    cabinClass: string;
    contactEmail: string;
    contactPhone: string;
    gstNumber: string | null;
    gstCompanyName: string | null;
    baseFare: number;
    taxes: number;
    markupAmount: number;
    convenienceFee: number;
    ancillaryAmount: number;
    discountAmount: number;
    totalAmount: number;
    expectedCommission: number;
    currency: string;
    segments: CanonicalSegment[];
    passengers: PassengerInput[];
    baggageOverride?: string;
    cabinOverride?: string;
    supplierRawContext?: Record<string, unknown>;
  }): DevBookingRecord {
    const record: DevBookingRecord = {
      id: params.id,
      bookingRef: params.bookingRef,
      idempotencyKey: params.idempotencyKey,
      userId: params.userId,
      offerId: params.offerId,
      externalOfferId: params.externalOfferId,
      supplierCode: params.supplierCode,
      supplierOrderId: null,
      pnr: null,
      status: "PENDING_PAYMENT",
      paymentStatus: "CREATED",
      tripType: params.tripType,
      cabinClass: params.cabinClass,
      contactEmail: params.contactEmail,
      contactPhone: params.contactPhone,
      gstNumber: params.gstNumber,
      gstCompanyName: params.gstCompanyName,
      baseFare: params.baseFare,
      taxes: params.taxes,
      markupAmount: params.markupAmount,
      convenienceFee: params.convenienceFee,
      ancillaryAmount: params.ancillaryAmount,
      discountAmount: params.discountAmount,
      totalAmount: params.totalAmount,
      expectedCommission: params.expectedCommission,
      currency: params.currency,
      eticketUrl: null,
      failureReason: null,
      confirmedAt: null,
      createdAt: new Date(),
      segments: params.segments.map((seg) => ({
        legIndex: seg.legIndex,
        segmentIndex: seg.segmentIndex,
        airlineCode: seg.airlineCode,
        airlineName: seg.airlineName,
        flightNumber: seg.flightNumber,
        originIata: seg.originIata,
        originTerminal: seg.originTerminal ?? null,
        destinationIata: seg.destinationIata,
        destTerminal: seg.destTerminal ?? null,
        departureAt: new Date(seg.departureAt),
        arrivalAt: new Date(seg.arrivalAt),
        durationMinutes: seg.durationMinutes,
        baggageCheckIn: params.baggageOverride ?? seg.baggageCheckIn,
        baggageCabin: params.cabinOverride ?? seg.baggageCabin,
      })),
      passengers: params.passengers.map((p) => ({
        paxType: p.paxType,
        title: p.title,
        firstName: p.firstName,
        lastName: p.lastName,
        gender: p.gender,
        dateOfBirth: new Date(p.dateOfBirth),
        nationality: p.nationality,
        ticketNumber: null,
        seatNumber: p.ancillaries?.seatNumber ?? null,
        ancillariesJson: p.ancillaries,
      })),
      supplierRawContext: params.supplierRawContext,
    };
    return this.saveBooking(record);
  },
};

