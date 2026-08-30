export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { queueRoutes } from "@/lib/routes.js";

export const { POST, GET, DELETE } = queueRoutes("reminders");
