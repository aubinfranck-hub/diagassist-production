import { createHash } from "node:crypto";
import { searchHpWeb } from "./hpwebClient";
import type { VehicleContext } from "./vehicleContext";

type Fetch = typeof fetch;
export type VinResolution = {
  source: "hp_web" | "nhtsa_vpic" | null;
  status: "matched" | "decoded" | "partial" | "not_found" | "unavailable";
  results: VehicleContext[];
  message?: string;
};

export function normalizeVin(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  const vin = value.trim().toUpperCase();
  return /^[A-HJ-NPR-Z0-9]{17}$/.test(vin) ? vin : undefined;
}

export function findVin(text: string): string | undefined {
  const vins = new Set(text.toUpperCase().match(/\b[A-HJ-NPR-Z0-9]{17}\b/g)?.filter(v => /\d/.test(v) && /[A-Z]/.test(v)) || []);
  return vins.size === 1 ? vins.values().next().value : undefined;
}

function field(value: unknown): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return;
  const cleaned = String(value).replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  return cleaned && !/^(not applicable|not available|n\/a|null)$/i.test(cleaned) ? cleaned.slice(0, 100) : undefined;
}

export function safeHpWebCatalogUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 400) return;
  try {
    const url = new URL(value);
    if (url.origin !== "https://fr.hp-web.in" || url.username || url.password || url.hash) return;
    if (!/^\/touch\/site\/layout\/[A-Za-z][A-Za-z0-9_-]*$/.test(url.pathname)) return;
    const allowed = new Set(["makeId", "modelGroupId", "modelTypeId"]);
    const keys = new Set<string>();
    for (const [key, value] of url.searchParams) {
      if (keys.has(key) || !allowed.has(key) || !/^[A-Za-z0-9_-]{1,64}$/.test(value)) return;
      keys.add(key);
    }
    return url.href;
  } catch {
    return undefined;
  }
}

export function makeVinResolver(
  hpLookup: (vin: string) => Promise<VehicleContext[]> = vin => searchHpWeb({ vin }, 1600),
  fetchVpic: Fetch = fetch,
) {
  const cache = new Map<string, { expires: number; data: VinResolution }>();
  const pending = new Map<string, Promise<VinResolution>>();

  async function lookup(vin: string): Promise<VinResolution> {
    try {
      const rows = (await hpLookup(vin)).filter(row => normalizeVin(row?.vin) === vin);
      const row = rows.length === 1 ? rows[0] : undefined;
      // Le gateway historique renvoie parfois les champs de la requête, pas une fiche.
      const catalogUrl = safeHpWebCatalogUrl(row?.catalogUrl);
      if (row && row.confirmed !== false && (row.confirmed === true || catalogUrl) &&
          !Object.hasOwn(row.technicalData ?? {}, "rawResultPreview") &&
          field(row.make) && field(row.model) && field(row.year)) {
        return { source: "hp_web", status: "matched", results: [{
          source: "hp_web", make: field(row.make)!, model: field(row.model)!, year: field(row.year),
          generation: field(row.generation), engine: field(row.engine), fuel: field(row.fuel),
          displacement: field(row.displacement), power: field(row.power), transmission: field(row.transmission),
          catalogUrl,
          retrievedAt: new Date().toISOString(),
        }] };
      }
    } catch {
      // Optional provider. Never include its response body, VIN or credentials in logs.
    }

    try {
      const response = await fetchVpic(
        "https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/" + encodeURIComponent(vin) + "?format=json",
        { signal: AbortSignal.timeout(6500), redirect: "error", headers: { Accept: "application/json" } },
      );
      if (!response.ok) throw new Error("vPIC unavailable");
      const data = await response.json() as { Results?: Record<string, unknown>[] };
      if (!Array.isArray(data.Results) || data.Results.length !== 1) throw new Error("Invalid vPIC response");
      const row = data.Results[0];
      if (normalizeVin(row?.VIN) !== vin) throw new Error("VIN mismatch");
      const make = field(row.Make), model = field(row.Model), year = field(row.ModelYear);
      const codes = field(row.ErrorCode)?.split(",").map(code => code.trim()) || [];
      if (make && model && year && codes.length === 1 && codes[0] === "0") {
        return { source: "nhtsa_vpic", status: "decoded", results: [{
          source: "nhtsa_vpic", make, model, year, engine: field(row.EngineModel),
          displacement: field(row.DisplacementL), fuel: field(row.FuelTypePrimary),
          retrievedAt: new Date().toISOString(),
        }], message: "Identification de base vPIC. Génération, équipement, pièces et clés non confirmés." };
      }
      if (make && model && year) {
        return { source: "nhtsa_vpic", status: "partial", results: [], message: "VIN non confirmé. Vérifiez la saisie et confirmez le véhicule sur la carte grise." };
      }
      return { source: "nhtsa_vpic", status: "not_found", results: [], message: "VIN non identifié. Confirmez la marque, le modèle et la motorisation sur la carte grise." };
    } catch {
      return { source: null, status: "unavailable", results: [], message: "Service VIN indisponible. Identifiez le véhicule manuellement ou réessayez." };
    }
  }

  return async function resolve(value: string): Promise<VinResolution> {
    const vin = normalizeVin(value);
    if (!vin) throw new TypeError("VIN invalide : 17 caractères, sans I, O ni Q.");
    const key = createHash("sha256").update(vin).digest("hex");
    const hit = cache.get(key);
    if (hit && hit.expires > Date.now()) return hit.data;
    if (hit) cache.delete(key);
    const inFlight = pending.get(key);
    if (inFlight) return inFlight;
    if (pending.size >= 32) {
      return { source: null, status: "unavailable", results: [], message: "Trop de recherches VIN simultanées. Réessayez." };
    }
    const work = lookup(vin).then(data => {
      if (data.status === "matched" || data.status === "decoded") {
        if (cache.size >= 500) cache.delete(cache.keys().next().value!);
        cache.set(key, { expires: Date.now() + 15 * 60000, data });
      }
      return data;
    }).finally(() => pending.delete(key));
    pending.set(key, work);
    return work;
  };
}

export const resolveVin = makeVinResolver();
export const resolvePublicVin = makeVinResolver(async () => []);

export function vinEvidence(data: VinResolution): string {
  const v = data.results[0];
  if (!v) return data.message || "VIN non confirmé. Ne pas deviner le véhicule.";
  return "Données VIN " + (data.source === "hp_web" ? "HP-Web" : "vPIC (identification de base)") + " : " +
    JSON.stringify({ marque: v.make, modèle: v.model, année: v.year, génération: v.generation, moteur: v.engine, carburant: v.fuel, cylindrée: v.displacement }) +
    ". Ne déduis jamais une référence de clé, un équipement ou une procédure qui n'est pas confirmé.";
}
