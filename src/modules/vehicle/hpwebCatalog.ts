import { safeHpWebCatalogUrl } from "./vinResolver";

import { licensedHpWebLinks } from "./hpwebDocuments";
import { hpDocumentCategories } from "./hpwebCategories";
type Category = typeof hpDocumentCategories[number];
type DocumentLink = { title: string; category: Category; url: string };
export type CatalogVehicle = {
  make: string; model: string; year?: string; generation?: string; engine?: string;
  fuel?: string; displacement?: string; catalogUrl?: string; documents?: DocumentLink[];
};
const record = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {};
function clean(v: unknown, max = 100) {
  if (typeof v !== "string" && typeof v !== "number") return undefined;
  return String(v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) || undefined;
}
export function catalogCandidates(values: unknown): CatalogVehicle[] {
  if (!Array.isArray(values)) return [];
  return values.slice(0, 40).flatMap(value => {
    const raw = record(value);
    const make = clean(raw.make), model = clean(raw.model);
    if (!make || !model) return [];
    const catalogUrl = safeHpWebCatalogUrl(raw.catalogUrl);
    const metadata = record(raw.technicalData);
    if (raw.confirmed === false || Object.hasOwn(metadata, "rawResultPreview")) return [];
    const seen = new Set<string>();
    const documents = (Array.isArray(metadata.documents) ? metadata.documents.slice(0, 40) : []).flatMap(value => {
      const raw = record(value);
      const title = typeof raw.title === "string" ? clean(raw.title, 140) : undefined;
      const category = hpDocumentCategories.find(c => c === raw.category);
      const url = title && licensedHpWebLinks([{ title, url: raw.url }], 140)[0]?.url;
      if (!title || !category || !url || seen.has(url)) return [];
      seen.add(url);
      return [{ title, category, url }];
    });
    return [{ make, model, year: clean(raw.year, 15), generation: clean(raw.generation), engine: clean(raw.engine),
      fuel: clean(raw.fuel), displacement: clean(raw.displacement), catalogUrl, documents }];
  });
}
