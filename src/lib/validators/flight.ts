import { z } from "zod";
import { MAX_MULTI_CITY_LEGS, MAX_PASSENGERS_PER_BOOKING } from "@/config/constants";

export const iataCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, "Must be a valid 3-letter IATA code");

export const searchLegSchema = z.object({
  origin: iataCodeSchema,
  destination: iataCodeSchema,
  departureDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
    .refine((d) => {
      const today = new Date().toISOString().slice(0, 10);
      return d >= today;
    }, "Departure date cannot be in the past"),
});

export const flightSearchSchema = z
  .object({
    tripType: z.enum(["ONE_WAY", "ROUND_TRIP", "MULTI_CITY"]),
    legs: z.array(searchLegSchema).min(1).max(MAX_MULTI_CITY_LEGS),
    passengers: z
      .object({
        adults: z.number().int().min(1).max(MAX_PASSENGERS_PER_BOOKING),
        children: z.number().int().min(0).max(MAX_PASSENGERS_PER_BOOKING),
        infants: z.number().int().min(0).max(MAX_PASSENGERS_PER_BOOKING),
      })
      .refine((p) => p.adults + p.children <= MAX_PASSENGERS_PER_BOOKING, {
        message: `Maximum ${MAX_PASSENGERS_PER_BOOKING} adult/child passengers allowed per booking`,
      })
      .refine((p) => p.infants <= p.adults, {
        message: "Number of infants cannot exceed number of adults",
      }),
    cabinClass: z.enum(["ECONOMY", "PREMIUM_ECONOMY", "BUSINESS", "FIRST"]).default("ECONOMY"),
    currency: z.enum(["INR", "USD", "EUR", "GBP", "AED"]).default("INR"),
    directOnly: z.boolean().optional().default(false),
  })
  .superRefine((data, ctx) => {
    for (let i = 0; i < data.legs.length; i++) {
      const leg = data.legs[i];
      if (!leg) continue;
      if (leg.origin === leg.destination) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Origin and destination airports cannot be the same",
          path: ["legs", i, "destination"],
        });
      }
      if (i > 0) {
        const prev = data.legs[i - 1];
        if (prev && leg.departureDate < prev.departureDate) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Return/next leg date cannot be earlier than the previous leg",
            path: ["legs", i, "departureDate"],
          });
        }
      }
    }
    if (data.tripType === "ONE_WAY" && data.legs.length !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "One-way search requires exactly 1 flight leg",
        path: ["legs"],
      });
    }
    if (data.tripType === "ROUND_TRIP" && data.legs.length !== 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Round-trip search requires exactly 2 flight legs",
        path: ["legs"],
      });
    }
    if (data.tripType === "MULTI_CITY" && data.legs.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Multi-city search requires at least 2 flight legs",
        path: ["legs"],
      });
    }
  });

export type FlightSearchInput = z.infer<typeof flightSearchSchema>;

