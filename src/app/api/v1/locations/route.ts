import { loadCountries } from "@/lib/locations/load";

export const runtime = "nodejs";

export function GET() {
  return Response.json({ countries: loadCountries() });
}
