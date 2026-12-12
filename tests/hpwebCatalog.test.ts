import { test } from "node:test";
import assert from "node:assert/strict";
import { catalogCandidates } from "../src/modules/vehicle/hpwebCatalog";

test("keeps both candidate generations and never invents documents", () => {
  const candidates = catalogCandidates([
    { make: "Hyundai", model: "Sonata", year: 2015, generation: "YF" },
    { make: "Hyundai", model: "Sonata", year: 2015, generation: "LF" },
  ]);
  assert.deepEqual(candidates.map(v => [v.generation, v.year, v.documents?.length]), [["YF", "2015", 0], ["LF", "2015", 0]]);
});
test("only returns allowed document metadata and discards external URLs and raw technical data", () => {
  const url = "https://fr.hp-web.in/touch/site/layout/wiring?modelTypeId=test_fixture";
  const [row] = catalogCandidates([{ make: "Hyundai", model: "Sonata", vin: "not returned",
    technicalData: { fullText: "not returned", documents: [
      { title: "Schéma de charge", category: "Schémas électriques", url },
      { title: "Doublon", category: "Schémas électriques", url },
      { title: "Externe", category: "Schémas électriques", url: "https://example.com/test" },
      { title: "Jeton", category: "Schémas électriques", url: url + "&token=test" },
    ] },
  }]);
  assert.deepEqual(row.documents, [{ title: "Schéma de charge", category: "Schémas électriques", url }]);
  assert.equal("technicalData" in row, false);
  assert.equal("vin" in row, false);
});
