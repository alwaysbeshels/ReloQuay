import { JOB_TRACKER_EXTENSION_VERSION } from "@/lib/extensions/job-tracker";

export const runtime = "nodejs";

export function GET() {
  return Response.json({
    version: JOB_TRACKER_EXTENSION_VERSION,
    readOnly: true,
    description:
      "ReloQuay exposes a relocation context for a separate job-application tracker. It does not store applications.",
    endpoints: [
      { method: "GET", path: "/api/v1/extension" },
      { method: "GET", path: "/api/v1/relocation-context", query: ["planId"] },
    ],
    context: {
      version: "number",
      planId: "string",
      updatedAt: "iso-8601",
      origin: "place | null",
      destination: "place | null",
      moveDate: "YYYY-MM-DD | null",
      grossAnnualOrigin: "number | null",
      salaryCurrency: "ISO code | null",
      salaryAnnual: "number | null",
      grossAnnualDestination: "number | null",
      destinationGrossIsConverted: "boolean",
      takeHomeAnnualOrigin: "number | null",
      takeHomeAnnualDestination: "number | null",
      taxYear: "number",
      filing: "single",
    },
  });
}
