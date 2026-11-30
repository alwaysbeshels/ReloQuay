import { listCurrencyCodes } from "@/lib/fx/fx";
import { loadCountries } from "@/lib/locations/load";

export const runtime = "nodejs";

export function GET() {
  return Response.json({ countries: loadCountries(), currencies: listCurrencyCodes() });
}
