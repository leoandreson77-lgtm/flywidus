import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { nanoid } from "nanoid";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";

export interface ApiEnvelope<T> {
  success: boolean;
  data: T | null;
  meta: {
    requestId: string;
    timestamp: string;
  };
  error: {
    code: string;
    message: string;
    details?: unknown;
  } | null;
}

export function apiSuccess<T>(data: T, status = 200): NextResponse<ApiEnvelope<T>> {
  return NextResponse.json(
    {
      success: true,
      data,
      meta: {
        requestId: `req_${nanoid(10)}`,
        timestamp: new Date().toISOString(),
      },
      error: null,
    },
    { status }
  );
}

export function handleApiError(err: unknown): NextResponse<ApiEnvelope<null>> {
  const requestId = `req_${nanoid(10)}`;
  const timestamp = new Date().toISOString();

  if (err instanceof AppError) {
    return NextResponse.json(
      {
        success: false,
        data: null,
        meta: { requestId, timestamp },
        error: {
          code: err.code,
          message: err.message,
          details: err.details,
        },
      },
      { status: err.statusCode }
    );
  }

  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        success: false,
        data: null,
        meta: { requestId, timestamp },
        error: {
          code: "VALIDATION_ERROR",
          message: "Validation failed",
          details: err.flatten().fieldErrors,
        },
      },
      { status: 400 }
    );
  }

  logger.error({ err, requestId }, "Unhandled API error");
  return NextResponse.json(
    {
      success: false,
      data: null,
      meta: { requestId, timestamp },
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred. Please try again later.",
      },
    },
    { status: 500 }
  );
}
