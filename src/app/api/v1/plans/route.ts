import { createPlan, listPlans } from "@/lib/plans";
import type { PlanInput } from "@/lib/plans";

export const runtime = "nodejs";

export function GET() {
  return Response.json({ plans: listPlans() });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as PlanInput;
  const plan = createPlan(body);
  return Response.json({ plan }, { status: 201 });
}
