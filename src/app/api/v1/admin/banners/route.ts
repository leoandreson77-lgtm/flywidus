import { NextRequest } from "next/server";
import { ADMIN_PERMISSIONS } from "@/config/constants";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/rbac";
import { bannerSchema } from "@/lib/validators/admin";

export async function GET() {
  try {
    await requireAdmin(ADMIN_PERMISSIONS.MANAGE_MARKETING);
    const banners = await prisma.promotionalBanner.findMany({ orderBy: { sortOrder: "asc" } });
    return apiSuccess({ banners });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireAdmin(ADMIN_PERMISSIONS.MANAGE_MARKETING);
    const body = await req.json();
    const input = bannerSchema.parse(body);

    const banner = await prisma.promotionalBanner.create({
      data: {
        ...input,
        validFrom: new Date(input.validFrom),
        validTo: new Date(input.validTo),
      },
    });

    await writeAuditLog({
      actorId: session.user.id,
      actorRole: session.user.role,
      action: "ADMIN_CREATE_BANNER",
      entityType: "PromotionalBanner",
      entityId: banner.id,
      afterState: { title: banner.title },
    });

    return apiSuccess({ banner }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await requireAdmin(ADMIN_PERMISSIONS.MANAGE_MARKETING);
    const id = req.nextUrl.searchParams.get("id");
    if (id) {
      await prisma.promotionalBanner.delete({ where: { id } });
      await writeAuditLog({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "ADMIN_DELETE_BANNER",
        entityType: "PromotionalBanner",
        entityId: id,
      });
    }
    return apiSuccess({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}

