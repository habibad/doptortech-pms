import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { getCurrentAuthenticatedUser, withNoStoreHeaders } from "@/server/auth";
import { resolveAuthorizationContext } from "@/server/security";

export async function GET() {
  await connection();

  try {
    const prisma = getPrisma();
    const sessionUser = await getCurrentAuthenticatedUser(prisma);

    if (!sessionUser) {
      return withNoStoreHeaders(
        jsonSuccess({
          authenticated: false,
          user: null,
        }),
      );
    }

    const user = await resolveAuthorizationContext(prisma, sessionUser);

    return withNoStoreHeaders(
      jsonSuccess({
        authenticated: true,
        user,
      }),
    );
  } catch (error) {
    return withNoStoreHeaders(jsonError(error, "api/auth/session"));
  }
}
