import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { NotificationService } from "@/services/notification.service";

const newsletterSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please enter a valid email address"),
});

export async function POST(req: NextRequest) {
  try {
    await enforceRateLimit(req, RATE_LIMITS.OTP);
    const body = await req.json();
    const { email } = newsletterSchema.parse(body);

    await prisma.newsletterSubscriber
      .upsert({
        where: { email },
        update: { isActive: true },
        create: { email, isActive: true },
      })
      .catch(() => undefined);

    await NotificationService.sendNewsletterLead(email);

    return apiSuccess({ subscribed: true, email });
  } catch (err) {
    return handleApiError(err);
  }
}

