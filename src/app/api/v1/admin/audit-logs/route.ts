import { ADMIN_PERMISSIONS } from "@/config/constants";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/rbac";

export async function GET() {
  try {
    await requireAdmin(ADMIN_PERMISSIONS.VIEW_AUDIT);
    const logs = await prisma.auditLog.findMany({
      include: { actor: { select: { email: true, name: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return apiSuccess({ logs });
  } catch (err) {
    return handleApiError(err);
  }
}

