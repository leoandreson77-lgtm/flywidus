import { prisma } from "@/lib/prisma";
import { redisCache } from "@/lib/redis";
import { apiSuccess } from "@/lib/api-response";

export const dynamic = "force-dynamic";

export async function GET() {
  let dbStatus = "down";
  let redisStatus = "down";

  try {
    await prisma.$queryRaw`SELECT 1`;
    dbStatus = "ok";
  } catch {
    dbStatus = "unavailable";
  }

  try {
    if (redisCache.status === "ready") {
      await redisCache.ping();
      redisStatus = "ok";
    } else {
      redisStatus = "degraded";
    }
  } catch {
    redisStatus = "unavailable";
  }

  return apiSuccess({
    status: dbStatus === "ok" ? "healthy" : "degraded",
    components: {
      database: dbStatus,
      redis: redisStatus,
    },
    version: "1.0.0",
  });
}

