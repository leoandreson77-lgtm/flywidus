export const APP_NAME = "Flywidus";
export const APP_DOMAIN = "flywidus.com";
export const SUPPORT_EMAIL = "support@flywidus.com";
export const SUPPORT_PHONE = "+91 1800-102-3456";

export const DEFAULT_CURRENCY = "INR";
export const OFFER_TTL_SECONDS = 900; // 15 minutes
export const SEARCH_CACHE_TTL_SECONDS = 300; // 5 minutes
export const PAYMENT_WINDOW_MINUTES = 15;
export const SUPPLIER_SEARCH_TIMEOUT_MS = 18000;
export const CONVENIENCE_FEE_INR = 299;
export const GST_RATE_ON_SERVICE_FEE = 0.18;

export const MAX_PASSENGERS_PER_BOOKING = 9;
export const MAX_MULTI_CITY_LEGS = 6;

export const CABIN_CLASS_LABELS = {
  ECONOMY: "Economy",
  PREMIUM_ECONOMY: "Premium Economy",
  BUSINESS: "Business",
  FIRST: "First Class",
} as const;

export const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: "₹",
  USD: "$",
  EUR: "€",
  GBP: "£",
  AED: "AED ",
};

export const ADMIN_PERMISSIONS = {
  VIEW_ANALYTICS: "VIEW_ANALYTICS",
  MANAGE_BOOKINGS: "MANAGE_BOOKINGS",
  MANAGE_REFUNDS: "MANAGE_REFUNDS",
  MANAGE_SUPPLIERS: "MANAGE_SUPPLIERS",
  MANAGE_PRICING: "MANAGE_PRICING",
  MANAGE_MARKETING: "MANAGE_MARKETING",
  MANAGE_USERS: "MANAGE_USERS",
  EXPORT_REPORTS: "EXPORT_REPORTS",
  VIEW_AUDIT: "VIEW_AUDIT",
} as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[keyof typeof ADMIN_PERMISSIONS];
