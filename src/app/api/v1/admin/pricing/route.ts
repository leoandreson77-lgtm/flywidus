import { NextRequest } from "next/server";
import { ADMIN_PERMISSIONS } from "@/config/constants";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { writeAuditLog } from "@/lib/audit";
import { ValidationError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/rbac";
import { commissionRuleSchema, couponSchema, markupRuleSchema } from "@/lib/validators/admin";

export async function GET() {
  try {
    await requireAdmin(ADMIN_PERMISSIONS.MANAGE_PRICING);
    const [markups, commissions, coupons, suppliers, airlines] = await Promise.all([
      prisma.markup.findMany({ include: { supplier: true }, orderBy: { priority: "desc" } }),
      prisma.commission.findMany({ include: { supplier: true }, orderBy: { priority: "desc" } }),
      prisma.coupon.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.supplier.findMany({ select: { id: true, code: true, name: true } }),
      prisma.airline.findMany({ select: { iataCode: true, name: true }, orderBy: { name: "asc" } }),
    ]);

    return apiSuccess({ markups, commissions, coupons, suppliers, airlines });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireAdmin(ADMIN_PERMISSIONS.MANAGE_PRICING);
    const body = (await req.json()) as { kind: string; data: unknown };

    if (body.kind === "MARKUP") {
      const input = markupRuleSchema.parse(body.data);
      const created = await prisma.markup.create({ data: input });
      await writeAuditLog({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "ADMIN_CREATE_MARKUP",
        entityType: "Markup",
        entityId: created.id,
        afterState: input,
      });
      return apiSuccess({ markup: created }, 201);
    }

    if (body.kind === "COMMISSION") {
      const input = commissionRuleSchema.parse(body.data);
      const created = await prisma.commission.create({ data: input });
      await writeAuditLog({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "ADMIN_CREATE_COMMISSION",
        entityType: "Commission",
        entityId: created.id,
        afterState: input,
      });
      return apiSuccess({ commission: created }, 201);
    }

    if (body.kind === "COUPON") {
      const input = couponSchema.parse(body.data);
      const created = await prisma.coupon.create({
        data: {
          ...input,
          validFrom: new Date(input.validFrom),
          validTo: new Date(input.validTo),
        },
      });
      await writeAuditLog({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "ADMIN_CREATE_COUPON",
        entityType: "Coupon",
        entityId: created.id,
        afterState: { code: created.code, discountValue: Number(created.discountValue) },
      });
      return apiSuccess({ coupon: created }, 201);
    }

    throw new ValidationError("Unknown pricing rule kind");
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await requireAdmin(ADMIN_PERMISSIONS.MANAGE_PRICING);
    const kind = req.nextUrl.searchParams.get("kind");
    const id = req.nextUrl.searchParams.get("id");
    if (!kind || !id) throw new ValidationError("kind and id query parameters are required");

    if (kind === "MARKUP") await prisma.markup.delete({ where: { id } });
    else if (kind === "COMMISSION") await prisma.commission.delete({ where: { id } });
    else if (kind === "COUPON") await prisma.coupon.delete({ where: { id } });

    await writeAuditLog({
      actorId: session.user.id,
      actorRole: session.user.role,
      action: `ADMIN_DELETE_${kind}`,
      entityType: kind,
      entityId: id,
    });

    return apiSuccess({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}

