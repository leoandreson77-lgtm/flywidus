import { NextRequest } from "next/server";
import { RateLimitError } from "@/lib/errors";
import { incrementCounter } from "@/lib/redis";

export interface RateLimitConfig {
  prefix: string;
  maxRequests: number;
  windowSeconds: number;
}

export const RATE_LIMITS = {
  SEARCH: { prefix: "rl:search", maxRequests: 30, windowSeconds: 60 },
  OTP: { prefix: "rl:otp", maxRequests: 5, windowSeconds: 300 },
  BOOKING: { prefix: "rl:booking", maxRequests: 15, windowSeconds: 60 },
  API_DEFAULT: { prefix: "rl:api", maxRequests: 120, windowSeconds: 60 },
} as const;

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.headers.get("cf-connecting-ip") ?? req.headers.get("x-real-ip") ?? "127.0.0.1";
}

export async function enforceRateLimit(
  req: NextRequest,
  config: RateLimitConfig,
  userId?: string | null
): Promise<void> {
  const identifier = userId ? `u:${userId}` : `ip:${getClientIp(req)}`;
  const key = `${config.prefix}:${identifier}`;
  const count = await incrementCounter(key, config.windowSeconds);

  if (count > config.maxRequests) {
    throw new RateLimitError(config.windowSeconds);
  }
}
