export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { ackRoute } from "@/lib/routes.js";

export const POST = ackRoute("reminders");
