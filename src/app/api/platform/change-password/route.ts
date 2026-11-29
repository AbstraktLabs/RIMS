import { parseBody, platformRoute } from "@/lib/api/handler";
import { changePasswordSchema } from "@/lib/validation/auth";
import { changePlatformPassword } from "@/controller/platform/controller";

export const POST = platformRoute(async ({ req, admin }) =>
  changePlatformPassword(admin.superAdminId, await parseBody(req, changePasswordSchema)),
);
