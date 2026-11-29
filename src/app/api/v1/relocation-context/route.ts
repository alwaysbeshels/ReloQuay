import { buildRelocationContext } from "@/lib/extensions/context";
import { listPlans } from "@/lib/plans";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const requested = url.searchParams.get("planId");
  const planId = requested ?? listPlans()[0]?.id;
  if (!planId) {
    return Response.json({ error: { code: "not_found", message: "No plan saved on this machine" } }, { status: 404 });
  }
  const context = await buildRelocationContext(planId);
  if (!context) {
    return Response.json({ error: { code: "not_found", message: "Plan not found" } }, { status: 404 });
  }
  return Response.json(context);
}
