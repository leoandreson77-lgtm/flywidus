export class AppError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly details?: unknown;

  constructor(message: string, code = "INTERNAL_ERROR", statusCode = 500, details?: unknown) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message = "Invalid request payload", details?: unknown) {
    super(message, "VALIDATION_ERROR", 400, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required") {
    super(message, "UNAUTHORIZED", 401);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to perform this action") {
    super(message, "FORBIDDEN", 403);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Resource not found") {
    super(message, "NOT_FOUND", 404);
  }
}

export class ConflictError extends AppError {
  constructor(message = "Conflict detected", code = "CONFLICT", details?: unknown) {
    super(message, code, 409, details);
  }
}

export class PriceChangedError extends AppError {
  constructor(oldTotal: number, newTotal: number, currency: string, updatedOfferId?: string) {
    super(
      "The airline fare has updated since your search. Please confirm the revised fare.",
      "PRICE_CHANGED",
      409,
      { oldTotal, newTotal, currency, updatedOfferId }
    );
  }
}

export class OfferExpiredError extends AppError {
  constructor(message = "This flight offer has expired. Please run a fresh search.") {
    super(message, "OFFER_EXPIRED", 410);
  }
}

export class RateLimitError extends AppError {
  constructor(retryAfterSeconds = 60) {
    super("Too many requests. Please slow down and try again.", "RATE_LIMITED", 429, {
      retryAfterSeconds,
    });
  }
}

export class SupplierError extends AppError {
  constructor(supplierCode: string, message: string, details?: unknown) {
    super(`[${supplierCode}] ${message}`, "SUPPLIER_ERROR", 502, details);
  }
}

export class PaymentError extends AppError {
  constructor(message: string, code = "PAYMENT_ERROR", details?: unknown) {
    super(message, code, 400, details);
  }
}

