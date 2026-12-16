import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";
import { registerManualPayments, ManualPayment } from "../src/modules/payments/manual";
import { catchAsyncRoutes } from "../src/modules/security/runtime";

test("manual Wave payment: off by default, server-side price, activated once by the admin only", async () => {
  const app = express(); catchAsyncRoutes(app); app.use(express.json());
  const fulfilled: ManualPayment[] = [];
  let failNext = false;
  await registerManualPayments(app, {
    requireAuth: (req: any, _res: any, next: any) => { req.session = { phone: String(req.headers["x-phone"] || "0700000001") }; next(); },
    requireAdminAuth: (_req: any, _res: any, next: any) => next(),
    quote: async (kind, item) => kind === "plan" && item === "lite" ? { amountXof: 6000, label: "Abonnement Lite" }
      : kind === "credits" && item === "pack-5" ? { amountXof: 1000, label: "Pack 5", units: 5 } : null,
    fulfil: async (p) => { if (failNext) { failNext = false; throw new Error("boom"); } fulfilled.push(p); },
  });
  const server = app.listen(0); await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  const call = async (path: string, method = "GET", body?: any, phone?: string) =>
    (await fetch(base + path, { method, headers: { "Content-Type": "application/json", ...(phone ? { "x-phone": phone } : {}) }, body: body ? JSON.stringify(body) : undefined })).json() as Promise<any>;
  try {
    assert.equal((await call("/api/payments/manual/mode")).enabled, false);
    assert.equal((await call("/api/payments/manual", "POST", { kind: "plan", item: "lite", payerPhone: "0700000009" })).success, false);

    assert.equal((await call("/api/admin/payments/manual/mode", "PUT", { enabled: true })).enabled, true);
    const mode = await call("/api/payments/manual/mode");
    assert.equal(mode.enabled, true);
    assert.ok(mode.wavePayLink.startsWith("https://pay.wave.com/"));

    // le montant envoyé par l'application est ignoré ; article inconnu et numéro manquant refusés
    const req = await call("/api/payments/manual", "POST", { kind: "plan", item: "lite", payerPhone: "07 00 00 00 09", amountXof: 1 });
    assert.equal(req.success, true);
    assert.equal(req.request.amountXof, 6000);
    assert.equal((await call("/api/payments/manual", "POST", { kind: "plan", item: "gold", payerPhone: "0700000009" })).success, false);
    assert.equal((await call("/api/payments/manual", "POST", { kind: "plan", item: "lite", payerPhone: "12" })).success, false);

    // rien n'est activé avant la validation
    assert.equal(fulfilled.length, 0);
    assert.equal((await call("/api/payments/manual/mine")).requests[0].status, "en_attente");
    assert.equal((await call("/api/payments/manual/mine", "GET", undefined, "0700000002")).requests.length, 0);

    // une activation qui échoue laisse la demande en attente
    failNext = true;
    assert.equal((await call(`/api/admin/payments/manual/${req.request.id}/approve`, "POST")).success, false);
    assert.equal((await call("/api/payments/manual/mine")).requests[0].status, "en_attente");

    // validation : une seule activation, même si on clique deux fois
    const [a, b] = await Promise.all([
      call(`/api/admin/payments/manual/${req.request.id}/approve`, "POST"),
      call(`/api/admin/payments/manual/${req.request.id}/approve`, "POST"),
    ]);
    assert.equal([a.success, b.success].filter(Boolean).length, 1);
    assert.equal(fulfilled.length, 1);
    assert.equal(fulfilled[0].item, "lite");
    assert.equal(fulfilled[0].payerPhone, "0700000009");
    assert.equal((await call(`/api/admin/payments/manual/${req.request.id}/reject`, "POST")).success, false);

    // refus : rien n'est activé, le motif est visible par le client
    const pack = await call("/api/payments/manual", "POST", { kind: "credits", item: "pack-5", payerPhone: "0700000009" });
    assert.equal(pack.request.units, 5);
    assert.equal((await call(`/api/admin/payments/manual/${pack.request.id}/reject`, "POST", { note: "Rien reçu" })).success, true);
    assert.equal(fulfilled.length, 1);
    const mine = (await call("/api/payments/manual/mine")).requests;
    assert.equal(mine.find((r: any) => r.id === pack.request.id).note, "Rien reçu");

    // pas plus de 3 demandes en attente par compte
    for (let i = 0; i < 3; i++) assert.equal((await call("/api/payments/manual", "POST", { kind: "plan", item: "lite", payerPhone: "0700000009" }, "0700000003")).success, true);
    assert.equal((await call("/api/payments/manual", "POST", { kind: "plan", item: "lite", payerPhone: "0700000009" }, "0700000003")).success, false);

    const admin = await call("/api/admin/payments/manual");
    assert.equal(admin.pendingCount, 3);
  } finally {
    server.close();
  }
});
