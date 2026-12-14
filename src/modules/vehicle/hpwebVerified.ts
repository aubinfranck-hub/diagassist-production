import type { CatalogVehicle } from "./hpwebCatalog";
import { licensedHpWebLinks } from "./hpwebDocuments";

const sonataCatalog = "https://fr.hp-web.in/touch/site/layout/modelTypes?modelGroupId=dg_1000849&makeId=m_300";
const title = "Phare gauche O156 · boîte automatique · conduite à gauche · halogènes avant 2017";
const url = "https://fr.hp-web.in/touch/site/layout/electronicComfort?typeId=t_319006403&currentSubject=ELECTRONICS&currentPage=SYSTEMS&vFSystemId=320549257&selectedComponentNumber=O156&groupId=ELECTRONICS&currentSubPage=COMPONENTS&haynesComfortElectronics=true&fromVesa=true";
const lookup = (s: string) => s.toLowerCase().trim().replace(/\s+/g, " ");
export const verifiedHpWebDemo = { title, url, vehicle: "Hyundai Sonata VII (LF) 2015 · 2.4 GDi G4KJ" };

export function officialHpWebFallback(input: { make: string; model: string; year: string; engine: string }): {
  catalogUrl?: string; variants: CatalogVehicle[];
} {
  if (lookup(input.make) !== "hyundai" || !/^sonata(?: vii(?: \(lf\))?| lf)?$/.test(lookup(input.model)))
    return { variants: [] };
  // The model menu is safe to offer without an engine code. Never attach the specific diagram to a 2.4 L/VIN guess.
  const engine = lookup(input.engine);
  if (input.year.trim() !== "2015" || !/^(?:g4kj|2[.,]4 gdi(?: g4kj)?)$/.test(engine))
    return { catalogUrl: sonataCatalog, variants: [] };
  const [document] = licensedHpWebLinks([{ title, url }], 140);
  return { catalogUrl: sonataCatalog, variants: [{
    make: "Hyundai", model: "Sonata", generation: "VII (LF)", year: "2015", engine: "2.4 GDi G4KJ",
    catalogUrl: sonataCatalog, documents: document ? [{ ...document, category: "Schémas électriques" }] : [],
  }] };
}
