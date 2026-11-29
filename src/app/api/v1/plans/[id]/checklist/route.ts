import { setChecklistItem } from "@/lib/plans";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function PUT(request: Request, context: Context) {
  const { id } = await context.params;
  const body = (await request.json()) as { itemId?: string; done?: boolean };
  if (!body.itemId || typeof body.done !== "boolean") {
    return Response.json({ error: { code: "bad_request", message: "itemId and done are required" } }, { status: 400 });
  }
  const plan = setChecklistItem(id, body.itemId, body.done);
  if (!plan) return Response.json({ error: { code: "not_found", message: "Plan not found" } }, { status: 404 });
  return Response.json({ plan });
}
