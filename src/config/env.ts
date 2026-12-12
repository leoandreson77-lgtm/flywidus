import { z } from "zod";
import { AppError } from "@/lib/errors";

const isProdEnv = process.env.NODE_ENV === "production";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_APP_NAME: z.string().default("Flywidus"),
  DATABASE_URL: z
    .string()
    .default("postgresql://flywidus:flywidus_dev_password@localhost:5432/flywidus?schema=public"),
  REDIS_CACHE_URL: z.string().default("redis://localhost:6379"),
  REDIS_QUEUE_URL: z.string().default("redis://localhost:6380"),
  AUTH_SECRET: z.string().min(16).default("dev-only-auth-secret-change-in-production"),
  AUTH_GOOGLE_ID: z.string().optional(),
  AUTH_GOOGLE_SECRET: z.string().optional(),
  ENCRYPTION_MASTER_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, "ENCRYPTION_MASTER_KEY must be 64 hex chars (32 bytes)")
    .default("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"),
  ENCRYPTION_KEY_VERSION: z.coerce.number().int().positive().default(1),

  // Suppliers (simulator is strictly forced off in production even if the env var is set)
  ENABLE_SANDBOX_SIMULATOR: z
    .enum(["true", "false"])
    .default(isProdEnv ? "false" : "true")
    .transform((v) => !isProdEnv && v === "true"),
  DUFFEL_ACCESS_TOKEN: z.string().optional(),
  DUFFEL_API_VERSION: z.string().default("v2"),
  AMADEUS_CLIENT_ID: z.string().optional(),
  AMADEUS_CLIENT_SECRET: z.string().optional(),
  AMADEUS_ENV: z.enum(["test", "production"]).default("test"),

  // Payment Gateways
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  CASHFREE_CLIENT_ID: z.string().optional(),
  CASHFREE_CLIENT_SECRET: z.string().optional(),
  CASHFREE_WEBHOOK_SECRET: z.string().optional(),
  CASHFREE_ENV: z.enum(["SANDBOX", "PRODUCTION"]).default("SANDBOX"),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),

  // Notifications
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  EMAIL_FROM: z.string().default("Flywidus Travel <bookings@flywidus.com>"),
  LEAD_NOTIFY_EMAIL: z.string().optional(),
  SMS_PROVIDER: z.enum(["console", "msg91"]).default("console"),
  MSG91_AUTH_KEY: z.string().optional(),

  // Storage
  S3_ENDPOINT: z.string().optional(),
  S3_BUCKET: z.string().default("flywidus-etickets"),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_PUBLIC_URL: z.string().optional(),

  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  GOOGLE_SITE_VERIFICATION: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment configuration:", parsed.error.flatten().fieldErrors);
  throw new Error("Environment validation failed");
}

export const env = parsed.data;

export function assertProductionSafety(): void {
  if (env.NODE_ENV === "production") {
    if (env.ENABLE_SANDBOX_SIMULATOR) {
      throw new AppError(
        "Sandbox simulator inventory is strictly prohibited in production. Set ENABLE_SANDBOX_SIMULATOR=false.",
        "CONFIGURATION_ERROR",
        503
      );
    }
  }
}

