import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { CURRENCY_SYMBOLS } from "@/config/constants";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(amount: number, currency = "INR"): string {
  const rounded = Math.round(amount);
  const symbol = CURRENCY_SYMBOLS[currency] ?? `${currency} `;
  if (currency === "INR") {
    return `${symbol}${rounded.toLocaleString("en-IN")}`;
  }
  return `${symbol}${rounded.toLocaleString("en-US")}`;
}

export function formatDuration(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function maskPassport(passportNumber?: string | null): string {
  if (!passportNumber) return "Not Provided";
  if (passportNumber.length <= 4) return "XXXX";
  return `${"X".repeat(passportNumber.length - 4)}${passportNumber.slice(-4)}`;
}

export function generateBookingRef(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 6; i++) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `FW-${suffix}`;
}

const INR_PER_CURRENCY: Record<string, number> = {
  INR: 1,
  USD: 85,
  GBP: 108,
  EUR: 92,
  AED: 23,
  SAR: 22.6,
  QAR: 23.3,
  KWD: 277,
  OMR: 221,
  BHD: 225,
  SGD: 63,
  AUD: 55,
  CAD: 61,
  THB: 2.5,
  MYR: 19,
  JPY: 0.56,
};

export function convertFromInr(amountInr: number, currency = "INR"): number {
  const rate = INR_PER_CURRENCY[currency.toUpperCase()] ?? 1;
  return Math.round((amountInr / rate) * 100) / 100;
}

export function convertToInr(amount: number, fromCurrency = "INR"): number {
  const upper = fromCurrency.toUpperCase();
  if (upper === "INR") return Math.round(amount * 100) / 100;
  const rate = INR_PER_CURRENCY[upper] ?? 1;
  return Math.round(amount * rate * 100) / 100;
}

