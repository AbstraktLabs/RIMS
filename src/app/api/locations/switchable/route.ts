import { tenantRoute } from "@/lib/api/handler";
import { switchableLocations } from "@/controller/settings/location-logins";

export const GET = tenantRoute({}, async ({ auth }) => switchableLocations(auth));
