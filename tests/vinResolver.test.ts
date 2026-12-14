import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { once } from "node:events";
import { findVin, makeVinResolver, normalizeVin, safeHpWebCatalogUrl, vinEvidence } from "../src/modules/vehicle/vinResolver";
import { registerHpWebRoutes } from "../src/modules/vehicle/hpweb.routes";

const vin = "5NPE24AF5FH000000"; // Synthetic fixture. Provider output mocked.
const row = { VIN: vin, Make: "HYUNDAI", Model: "Sonata", ModelYear: "2015", EngineModel: "DOHC GDI THETA-II", ErrorCode: "0" };
const licensed = { vin, source: "hp_web" as const, make: "Hyundai", model: "Sonata", year: 2015, generation: "LF", retrievedAt: "2026-12-10" };
const reply = (value: object) => new Response(JSON.stringify(value), {headers: {"Content-Type":"application/json"}});

test("VIN: syntax validation, no truncation or ambiguous pick", () => {
  assert.equal(normalizeVin(" " + vin.toLowerCase() + " "), vin);
  for (const bad of [null, 42, vin+"1", vin.slice(1), "I"+vin.slice(1)]) assert.equal(normalizeVin(bad), undefined);
  assert.equal(findVin("Voici le VIN : " + vin), vin);
  assert.equal(findVin("VIN " + vin + " ou " + vin.slice(0,-1)+"1"), undefined);
});

test("unique exact licensed match takes priority and strips raw technical data", async () => {
  const catalogUrl = "https://fr.hp-web.in/touch/site/layout/modelTypes?modelGroupId=dg_1&makeId=m_2";
  const lookup = makeVinResolver(async () => [{...licensed, catalogUrl, technicalData: {privateNotes: "do not copy"}}], async () => {
    assert.fail("vPIC should not be called");
  });
  const r = await lookup(vin);
  assert.equal(r.source,"hp_web"); assert.equal(r.status,"matched");
  assert.equal(r.results[0].generation,"LF"); assert.equal(r.results[0].technicalData,undefined);
  assert.equal(r.results[0].catalogUrl,catalogUrl);
});

test("HP-Web catalogue link rejects external, credentialed or session-bearing URLs", () => {
  for (const value of ["http://fr.hp-web.in/touch/site/layout/modelTypes", "https://fr.hp-web.in.evil.example/touch/site/layout/modelTypes", "https://usr:pwd@fr.hp-web.in/touch/site/layout/modelTypes", "https://fr.hp-web.in/touch/site/layout/modelTypes?token=private", "https://fr.hp-web.in/touch/site/layout/modelTypes#secret", "https://fr.hp-web.in/touch/site/layout/modelTypes?makeId=a&makeId=b", "https://fr.hp-web.in/"]) {
    assert.equal(safeHpWebCatalogUrl(value), undefined);
  }
});

test("fall back when HP-Web is down or returns an ambiguous/non-exact match; cache successes and coalesce concurrent requests", async () => {
  let calls=0;
  const lookup = makeVinResolver(async () => [licensed, {...licensed,generation:"YF"}], async (url) => {
    calls++; assert.match(String(url), /^https:\/\/vpic\.nhtsa\.dot\.gov\//);
    return reply({Results:[row]});
  });
  const [one,two] = await Promise.all([lookup(vin),lookup(vin)]);
  assert.equal(one.status,"decoded"); assert.equal(one.source,"nhtsa_vpic");
  assert.equal(one.results[0].model,"Sonata"); assert.equal(one.results[0].generation,undefined);
  assert.match(vinEvidence(one),/identification de base/);
  assert.deepEqual(one,two); assert.deepEqual(one,await lookup(vin)); assert.equal(calls,1);
});

test("a provider warning, empty match, or outage is never a confirmed vehicle", async () => {
  for (const [upstream,status] of [
    [reply({Results:[{...row,ErrorCode:"1"}]}),"partial"],
    [reply({Results:[{VIN:vin,ErrorCode:"7"}]}),"not_found"],
    [reply({Results:[{...row,VIN:"5NPE24AF5FH000001"}]}),"unavailable"],
    [new Response("outage",{status:503}),"unavailable"],
  ] as const) {
    const result=await makeVinResolver(async () => {throw Error("gateway down");}, async () => upstream)(vin);
    assert.equal(result.status,status); assert.deepEqual(result.results,[]);
  }
});

test("HTTP /api/vehicle/vin and legacy route reject invalid VINs and require authentication", async () => {
  const app=express(); app.use(express.json());
  registerHpWebRoutes(app,(req,res,next) => {if(["Bearer local-test","Bearer local-admin"].includes(req.headers.authorization || "")) next(); else res.sendStatus(401);},
    req => req.headers.authorization === "Bearer local-admin");
  const server=app.listen(0,"127.0.0.1");
  await once(server,"listening");
  try {
    const port=(server.address() as {port:number}).port;
    for (const path of ["/api/vehicle/vin","/api/vehicle/hp-web/search"]) {
      const url="http://127.0.0.1:"+port+path;
      const init={method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({vin:vin+"0"})};
      assert.equal((await fetch(url,init)).status,401);
      if (path.endsWith("/search")) {
        const forbidden=await fetch(url,{...init,headers:{...init.headers,Authorization:"Bearer local-test","X-Admin-Code":"ignored"}});
        assert.equal(forbidden.status,403);
        assert.equal(forbidden.headers.get("cache-control"),"no-store");
      }
      const response=await fetch(url,{...init,headers:{...init.headers,Authorization:path.endsWith("/search") ? "Bearer local-admin" : "Bearer local-test"}});
      assert.equal(response.status,400);
      assert.equal(response.headers.get("cache-control"),"no-store");
      assert.equal((await response.json() as {status:string}).status,"invalid");
    }
  } finally { server.close(); }
});

test("a gateway echo of the requested VIN must fall back to vPIC", async () => {
  const result = await makeVinResolver(async () => [{ ...licensed, confirmed: false,
    technicalData: { rawResultPreview: "legacy echo" },
  }], async () => reply({ Results: [row] }))(vin);
  assert.equal(result.source, "nhtsa_vpic");
  assert.equal(result.status, "decoded");
});
