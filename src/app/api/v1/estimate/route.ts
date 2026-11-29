import { buildEstimate } from "@/lib/estimate";
import type { EstimateRequest } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: EstimateRequest;
  try {
    body = (await request.json()) as EstimateRequest;
  } catch {
    return Response.json({ error: { code: "bad_request", message: "Invalid JSON" } }, { status: 400 });
  }
  if (!body.originCityId || !body.destinationCityId) {
    return Response.json(
      { error: { code: "bad_request", message: "originCityId and destinationCityId are required" } },
      { status: 400 },
    );
  }
  try {
    const estimate = await buildEstimate(body);
    return Response.json(estimate);
  } catch (error) {
    const message = error instanceof Error ? error.message : "estimate failed";
    const status = message === "Unknown city" ? 400 : 500;
    return Response.json(
      { error: { code: status === 400 ? "bad_request" : "estimate_failed", message } },
      { status },
    );
  }
}
