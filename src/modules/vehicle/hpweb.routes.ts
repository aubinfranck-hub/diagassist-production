import type { Express, Request, RequestHandler } from "express";
import { catalogCandidates } from "./hpwebCatalog";
import { searchHpWeb } from "./hpwebClient";
import { normalizeVin, resolveVin, resolvePublicVin } from "./vinResolver";
import type { VehicleSearchQuery } from "./vehicleContext";

export function registerHpWebRoutes(
  app: Express,
  requireAuth: RequestHandler,
  isAdminSession: (req: Request) => boolean,
): void {
  app.post(["/api/vehicle/vin", "/api/vehicle/hp-web/search"], requireAuth, async (req: any, res: any) => {
    const isHpWebRoute = req.path === "/api/vehicle/hp-web/search";
    res.set("Cache-Control", "no-store");
    if (isHpWebRoute && !isAdminSession(req)) {
      return res.status(403).json({ success: false, message: "Documentation HP-Web réservée aux administrateurs." });
    }
    try {
      const body = req.body || {};
      if (req.path === "/api/vehicle/vin" || (body.vin !== undefined && body.vin !== "")) {
        const vin = normalizeVin(body.vin);
        if (!vin) return res.status(400).json({ success: false, status: "invalid", results: [], message: "VIN invalide : 17 caractères, sans I, O ni Q." });
        const data = await (isHpWebRoute ? resolveVin : resolvePublicVin)(vin);
        const unavailable = data.status === "unavailable";
        return res.status(unavailable ? 503 : 200).json({ success: !unavailable, ...data });
      }
      // Champs bornés : le gateway est payant et le cache est en mémoire.
      const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
      const query: VehicleSearchQuery = {
        make: text(body.make, 40),
        model: text(body.model, 60),
        year: typeof body.year === "number" && Number.isInteger(body.year) && body.year > 1950 && body.year < 2100 ? body.year : text(body.year, 4),
        engine: text(body.engine, 60),
        q: text(body.q, 120),
      };

      if (!query.vin && !query.make && !query.model && !query.year && !query.engine && !query.q) {
        return res.status(400).json({ success: false, message: "Critère de recherche requis." });
      }

      const results = await searchHpWeb(query, 9000);
      return res.json({ success: true, results: catalogCandidates(results) });
    } catch (error: any) {
      console.error("[HP-WEB] Échec de la recherche véhicule");
      return res.status(502).json({
        success: false,
        message: "La base technique HP-Web est momentanément indisponible.",
      });
    }
  });
}
