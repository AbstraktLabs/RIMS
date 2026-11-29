import { parseBody, platformRoute } from "@/lib/api/handler";
import { updatePlatformProfileSchema } from "@/lib/validation/auth";
import { platformMe, updatePlatformProfile } from "@/controller/platform/controller";

export const GET = platformRoute(async ({ admin }) => platformMe(admin.superAdminId));

export const PATCH = platformRoute(async ({ req, admin }) =>
  updatePlatformProfile(admin.superAdminId, await parseBody(req, updatePlatformProfileSchema)),
);
