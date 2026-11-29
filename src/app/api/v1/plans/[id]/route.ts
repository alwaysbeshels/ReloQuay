import { deletePlan, updatePlan } from "@/lib/plans";
import type { PlanInput } from "@/lib/plans";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function PUT(request: Request, context: Context) {
  const { id } = await context.params;
  const body = (await request.json()) as PlanInput;
  const plan = updatePlan(id, body);
  if (!plan) return Response.json({ error: { code: "not_found", message: "Plan not found" } }, { status: 404 });
  return Response.json({ plan });
}

export async function DELETE(_request: Request, context: Context) {
  const { id } = await context.params;
  const removed = deletePlan(id);
  if (!removed) return Response.json({ error: { code: "not_found", message: "Plan not found" } }, { status: 404 });
  return Response.json({ ok: true });
}
