import { created, parseBody, parseQuery, platformRoute } from "@/lib/api/handler";
import { createOrganizationSchema } from "@/lib/validation/auth";
import { listOrganizations, listOrganizationsQuery } from "@/controller/platform/controller";
import { createOrganization } from "@/controller/platform/create-organization";

export const GET = platformRoute(async ({ req }) => listOrganizations(parseQuery(req, listOrganizationsQuery)));

export const POST = platformRoute(async ({ req }) => created(await createOrganization(await parseBody(req, createOrganizationSchema))));
