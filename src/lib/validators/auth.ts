import { z } from "zod";

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().toLowerCase().email("Valid email is required"),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[1-9]\d{7,14}$/, "Valid mobile number required")
    .optional(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(100)
    .regex(/[A-Z]/, "Password must contain an uppercase letter")
    .regex(/[0-9]/, "Password must contain a number"),
});

export const sendOtpSchema = z.object({
  channel: z.enum(["EMAIL", "SMS"]),
  target: z.string().trim().min(5).max(120),
});

export const verifyOtpSchema = z.object({
  channel: z.enum(["EMAIL", "SMS"]),
  target: z.string().trim().min(5).max(120),
  code: z.string().trim().regex(/^\d{6}$/, "OTP must be a 6-digit code"),
});

export const savedPassengerSchema = z.object({
  title: z.enum(["MR", "MRS", "MS", "MSTR", "MISS"]),
  firstName: z.string().trim().min(1).max(50),
  lastName: z.string().trim().min(1).max(50),
  gender: z.enum(["M", "F", "O"]),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  nationality: z.string().trim().toUpperCase().length(2).default("IN"),
  passportNumber: z.string().trim().toUpperCase().max(20).optional().or(z.literal("")),
  passportExpiry: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  issuingCountry: z.string().trim().toUpperCase().length(2).optional().or(z.literal("")),
  frequentFlyerNo: z.string().trim().max(30).optional().or(z.literal("")),
  preferredAirline: z.string().trim().toUpperCase().max(3).optional().or(z.literal("")),
  mealPreference: z.string().trim().max(30).optional().or(z.literal("")),
  seatPreference: z.string().trim().max(30).optional().or(z.literal("")),
});

