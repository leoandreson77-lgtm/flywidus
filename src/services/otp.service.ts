import { env } from "@/config/env";
import { cacheDel, cacheGet, cacheSet } from "@/lib/redis";
import { generateNumericOtp, sha256, timingSafeCompare } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { ValidationError } from "@/lib/errors";
import nodemailer from "nodemailer";

export type OtpChannelType = "EMAIL" | "SMS";

interface OtpRedisPayload {
  codeHash: string;
  attempts: number;
  expiresAt: number;
}

const OTP_TTL_SECONDS = 300;
const MAX_OTP_ATTEMPTS = 5;

export function normalizeOtpTarget(channel: OtpChannelType, rawTarget: string): string {
  const trimmed = rawTarget.trim();
  if (channel === "EMAIL") {
    return trimmed.toLowerCase();
  }
  return trimmed.replace(/[\s-]/g, "");
}

async function dispatchOtp(channel: OtpChannelType, target: string, code: string): Promise<void> {
  if (channel === "EMAIL") {
    if (env.SMTP_HOST && env.SMTP_PASS) {
      const transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_PORT === 465,
        auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
      });
      await transporter.sendMail({
        from: env.EMAIL_FROM,
        to: target,
        subject: `${code} is your Flywidus verification code`,
        text: `Your Flywidus login verification code is ${code}. It expires in 5 minutes. Do not share this code with anyone.`,
      });
      return;
    }
    logger.info({ channel, target, devOtp: env.NODE_ENV !== "production" ? code : "[HIDDEN]" }, "Email OTP dispatched (dev transport)");
    return;
  }

  // SMS dispatch
  if (env.SMS_PROVIDER === "msg91" && env.MSG91_AUTH_KEY) {
    const res = await fetch("https://control.msg91.com/api/v5/otp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        authkey: env.MSG91_AUTH_KEY,
      },
      body: JSON.stringify({
        mobile: target.replace(/^\+/, ""),
        otp: code,
      }),
    });
    if (!res.ok) {
      logger.error({ status: res.status, target }, "MSG91 OTP send failed");
      throw new Error("SMS gateway unavailable");
    }
    return;
  }

  logger.info({ channel, target, devOtp: env.NODE_ENV !== "production" ? code : "[HIDDEN]" }, "SMS OTP dispatched (console transport)");
}

export const OtpService = {
  async sendOtp(channel: OtpChannelType, rawTarget: string): Promise<{ expiresInSeconds: number }> {
    const target = normalizeOtpTarget(channel, rawTarget);
    const targetHash = sha256(`${channel}:${target}`);
    const cooldownKey = `otp:cooldown:${targetHash}`;

    const cooldown = await cacheGet<boolean>(cooldownKey);
    if (cooldown) {
      throw new ValidationError("Please wait 60 seconds before requesting another OTP.");
    }

    const code = generateNumericOtp(6);
    const codeHash = sha256(`${channel}:${target}:${code}`);
    const expiresAt = Date.now() + OTP_TTL_SECONDS * 1000;

    await cacheSet(`otp:code:${targetHash}`, { codeHash, attempts: 0, expiresAt }, OTP_TTL_SECONDS);
    await cacheSet(cooldownKey, true, 60);

    try {
      await prisma.otpVerification.create({
        data: {
          targetHash,
          channel,
          codeHash,
          expiresAt: new Date(expiresAt),
        },
      });
    } catch {
      // Non-fatal in dev/test when PostgreSQL is offline; Redis/memory store holds authoritative OTP state.
    }

    await dispatchOtp(channel, target, code);
    return { expiresInSeconds: OTP_TTL_SECONDS };
  },

  async verifyOtp(channel: OtpChannelType, rawTarget: string, code: string): Promise<{ verified: boolean; target: string }> {
    const target = normalizeOtpTarget(channel, rawTarget);
    const targetHash = sha256(`${channel}:${target}`);
    const cacheKey = `otp:code:${targetHash}`;

    const entry = await cacheGet<OtpRedisPayload>(cacheKey);
    if (!entry || Date.now() > entry.expiresAt) {
      return { verified: false, target };
    }

    if (entry.attempts >= MAX_OTP_ATTEMPTS) {
      await cacheDel(cacheKey);
      throw new ValidationError("Maximum OTP verification attempts exceeded. Request a new code.");
    }

    const candidateHash = sha256(`${channel}:${target}:${code.trim()}`);
    if (!timingSafeCompare(entry.codeHash, candidateHash)) {
      await cacheSet(
        cacheKey,
        { ...entry, attempts: entry.attempts + 1 },
        Math.max(1, Math.floor((entry.expiresAt - Date.now()) / 1000))
      );
      return { verified: false, target };
    }

    await cacheDel(cacheKey);
    return { verified: true, target };
  },
};

