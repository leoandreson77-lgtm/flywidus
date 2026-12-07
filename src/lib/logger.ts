import pino from "pino";
import { env } from "@/config/env";

export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "*.password",
      "*.passwordHash",
      "*.passportEnc",
      "*.encryptedPayload",
      "*.accessToken",
      "*.secret",
    ],
    censor: "[REDACTED]",
  },
  base: {
    service: "flywidus-ota",
    env: env.NODE_ENV,
  },
});

