import { idParam, parseBody, tenantRoute } from "@/lib/api/handler";
import { locationLoginSchema } from "@/lib/validation/settings";
import { setLocationLogin } from "@/controller/settings/location-logins";

// create or change a location's own login (owner / settings.manage only)
export const PUT = tenantRoute({ permission: "settings.manage" }, async ({ req, params, auth }) =>
  setLocationLogin(auth, idParam(params), await parseBody(req, locationLoginSchema)),
);
