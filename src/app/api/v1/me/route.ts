import { NextRequest } from "next/server";
import { z } from "zod";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/rbac";

const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  phone: z.string().trim().max(20).optional().nullable(),
  preferredCurrency: z.enum(["INR", "USD", "EUR", "GBP", "AED"]).optional(),
  preferredAirport: z.string().trim().toUpperCase().max(3).optional().nullable(),
  gstNumber: z.string().trim().toUpperCase().max(15).optional().nullable(),
  companyName: z.string().trim().max(120).optional().nullable(),
});

export async function GET() {
  try {
    const session = await requireSession();
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        profile: true,
      },
    });
    return apiSuccess({ user });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await requireSession();
    const body = await req.json();
    const input = updateProfileSchema.parse(body);

    const updated = await prisma.$transaction(async (tx) => {
      if (input.name !== undefined || input.phone !== undefined) {
        await tx.user.update({
          where: { id: session.user.id },
          data: {
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.phone !== undefined ? { phone: input.phone } : {}),
          },
        });
      }
      return tx.userProfile.upsert({
        where: { userId: session.user.id },
        update: {
          ...(input.name !== undefined ? { fullName: input.name } : {}),
          ...(input.preferredCurrency ? { preferredCurrency: input.preferredCurrency } : {}),
          ...(input.preferredAirport !== undefined ? { preferredAirport: input.preferredAirport } : {}),
          ...(input.gstNumber !== undefined ? { gstNumber: input.gstNumber } : {}),
          ...(input.companyName !== undefined ? { companyName: input.companyName } : {}),
        },
        create: {
          userId: session.user.id,
          fullName: input.name ?? session.user.name ?? "",
          preferredCurrency: input.preferredCurrency ?? "INR",
          preferredAirport: input.preferredAirport ?? null,
          gstNumber: input.gstNumber ?? null,
          companyName: input.companyName ?? null,
        },
      });
    });

    return apiSuccess({ profile: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

