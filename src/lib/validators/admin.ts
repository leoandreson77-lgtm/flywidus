import { z } from "zod";

export const markupRuleSchema = z.object({
  name: z.string().trim().min(2).max(100),
  supplierId: z.string().optional().nullable(),
  airlineCode: z.string().trim().toUpperCase().length(2).or(z.string().trim().toUpperCase().length(3)).optional().nullable(),
  routeScope: z.enum(["ALL", "DOMESTIC", "INTERNATIONAL", "SPECIFIC_ROUTE"]).default("ALL"),
  originIata: z.string().trim().toUpperCase().length(3).optional().nullable(),
  destinationIata: z.string().trim().toUpperCase().length(3).optional().nullable(),
  cabinClass: z.enum(["ECONOMY", "PREMIUM_ECONOMY", "BUSINESS", "FIRST"]).optional().nullable(),
  calcType: z.enum(["FLAT", "PERCENTAGE"]),
  value: z.number().min(0).max(100000),
  maxCap: z.number().min(0).max(100000).optional().nullable(),
  priority: z.number().int().min(0).max(1000).default(10),
  isActive: z.boolean().default(true),
});

export const commissionRuleSchema = z.object({
  name: z.string().trim().min(2).max(100),
  supplierId: z.string().optional().nullable(),
  airlineCode: z.string().trim().toUpperCase().min(2).max(3).optional().nullable(),
  routeScope: z.enum(["ALL", "DOMESTIC", "INTERNATIONAL", "SPECIFIC_ROUTE"]).default("ALL"),
  originIata: z.string().trim().toUpperCase().length(3).optional().nullable(),
  destinationIata: z.string().trim().toUpperCase().length(3).optional().nullable(),
  cabinClass: z.enum(["ECONOMY", "PREMIUM_ECONOMY", "BUSINESS", "FIRST"]).optional().nullable(),
  calcType: z.enum(["FLAT", "PERCENTAGE"]),
  value: z.number().min(0).max(100000),
  priority: z.number().int().min(0).max(1000).default(10),
  isActive: z.boolean().default(true),
});

export const couponSchema = z.object({
  code: z.string().trim().toUpperCase().min(3).max(30),
  title: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).optional(),
  discountType: z.enum(["FLAT", "PERCENTAGE"]),
  discountValue: z.number().positive(),
  minOrderAmount: z.number().min(0).default(0),
  maxDiscount: z.number().positive().optional().nullable(),
  airlineCode: z.string().trim().toUpperCase().min(2).max(3).optional().nullable(),
  routeScope: z.enum(["ALL", "DOMESTIC", "INTERNATIONAL", "SPECIFIC_ROUTE"]).default("ALL"),
  maxUsesTotal: z.number().int().positive().optional().nullable(),
  maxUsesPerUser: z.number().int().positive().default(1),
  validFrom: z.string(),
  validTo: z.string(),
  isActive: z.boolean().default(true),
});

export const bannerSchema = z.object({
  title: z.string().trim().min(2).max(120),
  subtitle: z.string().trim().max(240).optional(),
  badgeText: z.string().trim().max(40).optional(),
  imageUrl: z.string().url(),
  ctaLabel: z.string().trim().min(2).max(40).default("Book Now"),
  ctaUrl: z.string().min(1),
  placement: z.string().default("HOME_HERO"),
  sortOrder: z.number().int().default(0),
  validFrom: z.string(),
  validTo: z.string(),
  isActive: z.boolean().default(true),
});

export const supplierUpdateSchema = z.object({
  isActive: z.boolean().optional(),
  priority: z.number().int().min(1).max(1000).optional(),
  environment: z.enum(["SANDBOX", "PRODUCTION"]).optional(),
  credentialsPayload: z.record(z.string(), z.string()).optional(),
});

export const refundDecisionSchema = z.object({
  action: z.enum(["APPROVE", "REJECT"]),
  supplierDeduction: z.number().min(0).optional(),
  platformFee: z.number().min(0).optional(),
  notes: z.string().max(500).optional(),
});

