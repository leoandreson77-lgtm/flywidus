import { auth } from "@/lib/auth";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import type { AdminPermission } from "@/config/constants";

export async function requireSession() {
  const session = await auth();
  if (!session?.user?.id) {
    throw new UnauthorizedError("Please sign in to access this resource");
  }
  return session;
}

export async function requireAdmin(requiredPermission?: AdminPermission) {
  const session = await requireSession();
  if (session.user.role !== "ADMIN") {
    throw new ForbiddenError("Administrator privileges required");
  }
  if (requiredPermission && !session.user.permissions.includes(requiredPermission)) {
    throw new ForbiddenError(`Missing required permission: ${requiredPermission}`);
  }
  return session;
}

