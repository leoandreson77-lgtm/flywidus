import { NextRequest } from "next/server";
import { z } from "zod";
import { ADMIN_PERMISSIONS } from "@/config/constants";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { writeAuditLog } from "@/lib/audit";
import { encryptField } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/rbac";
import { supplierUpdateSchema } from "@/lib/validators/admin";

const patchSupplierSchema = supplierUpdateSchema.extend({
  supplierId: z.string().min(4),
});

export async function GET() {
  try {
    await requireAdmin(ADMIN_PERMISSIONS.MANAGE_SUPPLIERS);
    const suppliers = await prisma.supplier.findMany({
      include: {
        credentials: {
          select: { id: true, environment: true, isActive: true, keyVersion: true, updatedAt: true },
        },
      },
      orderBy: { priority: "asc" },
    });
    return apiSuccess({ suppliers });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await requireAdmin(ADMIN_PERMISSIONS.MANAGE_SUPPLIERS);
    const body = await req.json();
    const input = patchSupplierSchema.parse(body);

    const updated = await prisma.supplier.update({
      where: { id: input.supplierId },
      data: {
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
      },
    });

    if (input.credentialsPayload && input.environment) {
      const { encrypted, keyVersion } = encryptField(JSON.stringify(input.credentialsPayload));
      await prisma.supplierCredential.upsert({
        where: {
          supplierId_environment: {
            supplierId: updated.id,
            environment: input.environment,
          },
        },
        update: { encryptedPayload: encrypted, keyVersion, isActive: true },
        create: {
          supplierId: updated.id,
          environment: input.environment,
          encryptedPayload: encrypted,
          keyVersion,
          isActive: true,
        },
      });
    }

    await writeAuditLog({
      actorId: session.user.id,
      actorRole: session.user.role,
      action: "ADMIN_UPDATE_SUPPLIER",
      entityType: "Supplier",
      entityId: updated.id,
      afterState: {
        isActive: updated.isActive,
        priority: updated.priority,
        credentialsUpdated: Boolean(input.credentialsPayload),
      },
    });

    return apiSuccess({ supplier: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

