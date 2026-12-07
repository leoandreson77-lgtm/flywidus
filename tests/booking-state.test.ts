import { describe, expect, it } from "vitest";
import { assertValidBookingTransition } from "@/services/booking-state";

describe("Booking State Machine", () => {
  it("permits valid payment capture and ticketing confirmation flow", () => {
    expect(() => assertValidBookingTransition("INITIATED", "PENDING_PAYMENT")).not.toThrow();
    expect(() => assertValidBookingTransition("PENDING_PAYMENT", "PAYMENT_PROCESSING")).not.toThrow();
    expect(() => assertValidBookingTransition("PAYMENT_PROCESSING", "PAYMENT_CAPTURED")).not.toThrow();
    expect(() => assertValidBookingTransition("PAYMENT_CAPTURED", "TICKETING_IN_PROGRESS")).not.toThrow();
    expect(() => assertValidBookingTransition("TICKETING_IN_PROGRESS", "CONFIRMED")).not.toThrow();
  });

  it("blocks direct confirmation without verified payment capture", () => {
    expect(() => assertValidBookingTransition("PENDING_PAYMENT", "CONFIRMED")).toThrow();
    expect(() => assertValidBookingTransition("PAYMENT_FAILED", "CONFIRMED")).toThrow();
    expect(() => assertValidBookingTransition("CANCELLED", "CONFIRMED")).toThrow();
  });
});

