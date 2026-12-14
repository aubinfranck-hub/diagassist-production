import { test } from "node:test";
import assert from "node:assert/strict";
import { catalogCandidates } from "../src/modules/vehicle/hpwebCatalog";
import { filterHpWebDocuments, licensedHpWebLinks } from "../src/modules/vehicle/hpwebDocuments";

const link = "https://fr.hp-web.in/touch/site/layout/document?modelTypeId=dg_123&documentId=dg_456";
test("a technical document may have a document ID, but catalog results never expose foreign links or credentials", () => {
  const result = catalogCandidates([{ make: "Hyundai", model: "Sonata", technicalData: { documents: [
    { title: "Schéma de charge", category: "Schémas électriques", url: link },
    { title: "Autre", category: "Procédures", url: link + "&token=example" },
  ] } }]);
  assert.equal(result[0]?.documents?.length, 1);
  assert.equal(result[0]?.documents?.[0]?.url, link);
});
test("browser-local document metadata is validated, bounded and deduplicated", () => {
  const make = (url: string) => ({ title: "  Schéma électrique  ", url });
  assert.deepEqual(licensedHpWebLinks([
    make(link), make(link), make(link.replace("fr.hp-web.in", "fr.hp-web.in.example.org")),
    make(link + "&documentId=duplicated"), make(link + "&token=test"), make("javascript:alert(1)"),
  ]), [{ title: "Schéma électrique", url: link }]);
});
test("the page filters by all words across titles and categories, without requiring accents", () => {
  const docs = [{ title: "Schéma de charge", category: "Schémas électriques", url: link },
    { title: "Contrôle de charge", category: "Procédures", url: link }];
  assert.deepEqual(filterHpWebDocuments(docs, "electriques charge"), [docs[0]]);
  assert.deepEqual(filterHpWebDocuments(docs, "charge", "Procédures"), [docs[1]]);
  assert.deepEqual(filterHpWebDocuments(docs, "ABS"), []);
});

test("the legacy gateway echo is not shown as a catalog result", () => {
  const request = { make: "Hyundai", model: "Sonata", year: 2015 };
  assert.deepEqual(catalogCandidates([{ ...request, confirmed: false }]), []);
  assert.deepEqual(catalogCandidates([{ ...request, technicalData: { rawResultPreview: "text" } }]), []);
});

test("real HP-Web routes use path-specific non-secret navigation parameters", () => {
  const verifiedPattern = "https://fr.hp-web.in/touch/site/layout/electronicComfort?typeId=test&vFSystemId=test&selectedComponentNumber=O156&fromVesa=true";
  const entry = { title: "Schéma de câblage actuellement ouvert", url: verifiedPattern };
  assert.deepEqual(licensedHpWebLinks([entry]), [entry]);
  assert.deepEqual(licensedHpWebLinks([{...entry,url: verifiedPattern + "&vrid=restricted"}]), []);
  assert.deepEqual(licensedHpWebLinks([{...entry,url: verifiedPattern.replace("electronicComfort","unknown")}]), []);
});
