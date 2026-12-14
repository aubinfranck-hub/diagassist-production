import { test } from "node:test";
import assert from "node:assert/strict";
import { officialHpWebFallback, verifiedHpWebDemo } from "../src/modules/vehicle/hpwebVerified";

const base = { make: "Hyundai", model: "Sonata", year: "2015", engine: "2.4 GDi G4KJ" };
test("official fallback gives the confirmed 2015 LF G4KJ document, preserving equipment constraints", () => {
  const { variants } = officialHpWebFallback(base);
  assert.equal(variants[0]?.documents?.[0]?.url, verifiedHpWebDemo.url);
  assert.match(variants[0]?.documents?.[0]?.title || "", /halogènes avant 2017/);
});
test("ambiguous, adjacent or conflicting variants never receive the specific schema", () => {
  for (const change of [{ engine: "" }, {engine: "2.4 essence"}, {engine:"G4KE 2.4 MPI"}, {year:"2017"}, {model:"Sonata YF"}, {make:"Kia"}]) {
    assert.equal(officialHpWebFallback({...base,...change}).variants.length,0);
  }
  assert.ok(officialHpWebFallback({...base,engine:"2.4 essence"}).catalogUrl);
  assert.equal(officialHpWebFallback({...base,model:"Sonata YF"}).catalogUrl, undefined);
});
