import { NextRequest } from "next/server";
import { z } from "zod";
import { ADMIN_PERMISSIONS } from "@/config/constants";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/rbac";

const toggleAirlineSchema = z.object({
  type: z.enum(["AIRLINE", "USER_STATUS"]),
  id: z.string(),
  isActive: z.boolean().optional(),
  status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
});

export async function GET() {
  try {
    await requireAdmin(ADMIN_PERMISSIONS.VIEW_ANALYTICS);
    const [customers, roles, airlines] = await Promise.all([
      prisma.user.findMany({
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          status: true,
          createdAt: true,
          _count: { select: { bookings: true } },
          adminUser: { include: { role: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.role.findMany(),
      prisma.airline.findMany({ orderBy: { name: "asc" } }),
    ]);

    return apiSuccess({ customers, roles, airlines });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await requireAdmin(ADMIN_PERMISSIONS.MANAGE_USERS);
    const body = await req.json();
    const input = toggleAirlineSchema.parse(body);

    if (input.type === "AIRLINE" && input.isActive !== undefined) {
      const airline = await prisma.airline.update({
        where: { iataCode: input.id },
        data: { isActive: input.isActive },
      });
      await writeAuditLog({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "ADMIN_TOGGLE_AIRLINE",
        entityType: "Airline",
        entityId: input.id,
        afterState: { isActive: input.isActive },
      });
      return apiSuccess({ airline });
    }

    if (input.type === "USER_STATUS" && input.status) {
      const user = await prisma.user.update({
        where: { id: input.id },
        data: { status: input.status },
        select: { id: true, status: true },
      });
      await writeAuditLog({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "ADMIN_UPDATE_USER_STATUS",
        entityType: "User",
        entityId: input.id,
        afterState: { status: input.status },
      });
      return apiSuccess({ user });
    }

    return apiSuccess({ ok: false });
  } catch (err) {
    return handleApiError(err);
  }
}

