import { NextRequest } from "next/server";
import { encryptField } from "@/lib/crypto";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/rbac";
import { maskPassport } from "@/lib/utils";
import { savedPassengerSchema } from "@/lib/validators/auth";

export async function GET() {
  try {
    const session = await requireSession();
    const rows = await prisma.passenger.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: "desc" },
    });
    const passengers = rows.map((p) => ({
      ...p,
      passportEnc: undefined,
      passportMasked: p.passportLast4 ? maskPassport(`XXXX${p.passportLast4}`) : null,
    }));
    return apiSuccess({ passengers });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession();
    const body = await req.json();
    const input = savedPassengerSchema.parse(body);

    const passportEnc = input.passportNumber
      ? encryptField(input.passportNumber).encrypted
      : null;

    const created = await prisma.passenger.create({
      data: {
        userId: session.user.id,
        title: input.title,
        firstName: input.firstName,
        lastName: input.lastName,
        gender: input.gender,
        dateOfBirth: new Date(input.dateOfBirth),
        nationality: input.nationality,
        passportEnc,
        passportLast4: input.passportNumber ? input.passportNumber.slice(-4) : null,
        passportExpiry: input.passportExpiry ? new Date(input.passportExpiry) : null,
        issuingCountry: input.issuingCountry || null,
        frequentFlyerNo: input.frequentFlyerNo || null,
        preferredAirline: input.preferredAirline || null,
        mealPreference: input.mealPreference || null,
        seatPreference: input.seatPreference || null,
      },
    });

    return apiSuccess({ passenger: { ...created, passportEnc: undefined } }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await requireSession();
    const id = req.nextUrl.searchParams.get("id");
    if (id) {
      await prisma.passenger.deleteMany({
        where: { id, userId: session.user.id },
      });
    }
    return apiSuccess({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}

