import { assertProductionSafety, env } from "@/config/env";
import { decryptField } from "@/lib/crypto";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { cacheGet, cacheSet } from "@/lib/redis";
import { AmadeusEnterpriseAdapter } from "@/services/suppliers/amadeus.adapter";
import { DuffelAdapter } from "@/services/suppliers/duffel.adapter";
import { SandboxSimulatorAdapter } from "@/services/suppliers/sandbox-simulator.adapter";
import type { IFlightSupplierAdapter } from "@/services/suppliers/supplier.interface";
import type { SupplierCode } from "@/types/flight";

interface CircuitState {
  failures: number;
  openUntil?: number;
}

const CIRCUIT_FAILURE_THRESHOLD = 4;
const CIRCUIT_OPEN_MS = 60_000;

export const SupplierRegistry = {
  async isCircuitOpen(code: SupplierCode): Promise<boolean> {
    const state = await cacheGet<CircuitState>(`circuit:${code}`);
    if (!state?.openUntil) return false;
    return Date.now() < state.openUntil;
  },

  async recordSuccess(code: SupplierCode): Promise<void> {
    await cacheSet(`circuit:${code}`, { failures: 0 }, 300);
  },

  async recordFailure(code: SupplierCode): Promise<void> {
    const current = (await cacheGet<CircuitState>(`circuit:${code}`)) ?? { failures: 0 };
    const failures = current.failures + 1;
    const next: CircuitState = {
      failures,
      openUntil: failures >= CIRCUIT_FAILURE_THRESHOLD ? Date.now() + CIRCUIT_OPEN_MS : undefined,
    };
    await cacheSet(`circuit:${code}`, next, 300);
    if (next.openUntil) {
      logger.warn({ supplierCode: code }, "Supplier circuit breaker opened for 60s");
    }
  },

  async getAdapter(code: SupplierCode): Promise<IFlightSupplierAdapter> {
    assertProductionSafety();

    if (code === "SANDBOX_SIM") {
      if (env.NODE_ENV === "production" || !env.ENABLE_SANDBOX_SIMULATOR) {
        throw new Error("Sandbox simulator is disabled in production");
      }
      return new SandboxSimulatorAdapter();
    }

    // Check DB-stored encrypted credentials first
    try {
      const supplier = await prisma.supplier.findUnique({
        where: { code },
        include: {
          credentials: {
            where: {
              isActive: true,
              environment: env.NODE_ENV === "production" ? "PRODUCTION" : "SANDBOX",
            },
          },
        },
      });

      const cred = supplier?.credentials[0];
      if (cred) {
        const parsed = JSON.parse(decryptField(cred.encryptedPayload)) as Record<string, string>;
        if (code === "DUFFEL" && parsed.accessToken) {
          return new DuffelAdapter(parsed.accessToken);
        }
        if (code === "AMADEUS" && parsed.clientId && parsed.clientSecret) {
          return new AmadeusEnterpriseAdapter(
            parsed.clientId,
            parsed.clientSecret,
            env.NODE_ENV === "production" ? "production" : "test"
          );
        }
      }
    } catch {
      // Fallback to env credentials if DB is offline during unit testing
    }

    if (code === "DUFFEL") {
      return new DuffelAdapter();
    }
    if (code === "AMADEUS") {
      return new AmadeusEnterpriseAdapter();
    }

    throw new Error(`Unsupported or unconfigured supplier adapter: ${code}`);
  },

  async getActiveAdapters(): Promise<IFlightSupplierAdapter[]> {
    assertProductionSafety();
    const adapters: IFlightSupplierAdapter[] = [];

    if (env.DUFFEL_ACCESS_TOKEN) {
      if (!(await this.isCircuitOpen("DUFFEL"))) {
        adapters.push(await this.getAdapter("DUFFEL"));
      }
    }

    if (env.AMADEUS_CLIENT_ID && env.AMADEUS_CLIENT_SECRET) {
      if (!(await this.isCircuitOpen("AMADEUS"))) {
        adapters.push(await this.getAdapter("AMADEUS"));
      }
    }

    // Also inspect DB-active suppliers with credentials
    try {
      const dbSuppliers = await prisma.supplier.findMany({
        where: { isActive: true },
        orderBy: { priority: "asc" },
      });
      for (const s of dbSuppliers) {
        const code = s.code as SupplierCode;
        if (code === "SANDBOX_SIM") continue;
        if (adapters.some((a) => a.supplierCode === code)) continue;
        if (code === "DUFFEL" || code === "AMADEUS") {
          try {
            const credExists = await prisma.supplierCredential.findFirst({
              where: { supplierId: s.id, isActive: true },
            });
            if (credExists && !(await this.isCircuitOpen(code))) {
              adapters.push(await this.getAdapter(code));
            }
          } catch {
            // Skip unconfigured adapter
          }
        }
      }
    } catch {
      // DB offline fallback
    }

    // Only fall back to sandbox simulator in non-production when explicitly allowed
    if (adapters.length === 0 && env.NODE_ENV !== "production" && env.ENABLE_SANDBOX_SIMULATOR) {
      adapters.push(new SandboxSimulatorAdapter());
    }

    return adapters;
  },
};

