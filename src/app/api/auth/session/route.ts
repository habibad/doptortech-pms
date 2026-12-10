import { connection } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { getCurrentAuthenticatedUser, withNoStoreHeaders } from "@/server/auth";

export async function GET() {
  await connection();

  try {
    const prisma = getPrisma();
    const user = await getCurrentAuthenticatedUser(prisma);

    if (!user) {
      return withNoStoreHeaders(
        jsonSuccess({
          authenticated: false,
          user: null,
        }),
      );
    }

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
