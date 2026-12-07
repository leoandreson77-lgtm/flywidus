import { describe, expect, it } from "vitest";
import { decryptField, encryptField, generateNumericOtp, sha256, timingSafeCompare } from "@/lib/crypto";

describe("Crypto Utilities", () => {
  it("encrypts and decrypts sensitive fields via AES-256-GCM", () => {
    const secret = JSON.stringify({ accessToken: "duffel_live_secret_123" });
    const { encrypted, keyVersion } = encryptField(secret);

    expect(keyVersion).toBe(1);
    expect(encrypted).toMatch(/^v1:[0-9a-f]+:[0-9a-f]+:[0-9a-f]+$/);
    expect(decryptField(encrypted)).toBe(secret);
  });

  it("rejects tampered ciphertext", () => {
    const { encrypted } = encryptField("P1234567");
    const tampered = encrypted.slice(0, -2) + (encrypted.endsWith("00") ? "ff" : "00");
    expect(() => decryptField(tampered)).toThrow();
  });

  it("performs timing-safe string comparison and OTP generation", () => {
    const hash = sha256("EMAIL:user@flywidus.com:123456");
    expect(timingSafeCompare(hash, hash)).toBe(true);
    expect(timingSafeCompare(hash, sha256("other"))).toBe(false);

    const otp = generateNumericOtp(6);
    expect(otp).toMatch(/^\d{6}$/);
  });
});

