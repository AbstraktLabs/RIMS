import { parseBody, publicRoute } from "@/lib/api/handler";
import { REFRESH_COOKIE } from "@/lib/auth/cookies";
import { loginSchema } from "@/lib/validation/auth";
import { uuid } from "@/lib/validation/common";
import { clientIp, enforceRateLimit, resetRateLimit } from "@/lib/rate-limit";
import { locationLogin, logout } from "@/controller/auth/controller";
import { sessionResponse } from "@/controller/auth/respond";

const schema = loginSchema.extend({ locationId: uuid });

// Sign in with a location's own login to open that location (location switcher).
export const POST = publicRoute(async ({ req }) => {
  const input = await parseBody(req, schema);
  await enforceRateLimit({ scope: "login-ip", identifier: clientIp(req), limit: 30, windowSeconds: 900 });
  await enforceRateLimit({ scope: "login", identifier: input.email, limit: 5, windowSeconds: 900 });
  const result = await locationLogin(input, req.headers.get("user-agent"));
  await resetRateLimit("login", input.email);
  await logout(req.cookies.get(REFRESH_COOKIE)?.value); // the previous login ends here
  return sessionResponse(result);
});
