import crypto from "crypto";
import type { Express } from "express";

// Paiement manuel de secours (panne Jèko) : le client paie par Wave sur le lien marchand, déclare
// son paiement dans l'application, et l'administrateur valide après avoir vu l'argent arriver.
// Rien n'est activé tant que l'admin n'a pas validé. Le mode s'allume et s'éteint depuis l'admin,
// sans redéploiement ; il est éteint par défaut (sauf PAIEMENT_MANUEL=1 au premier démarrage).

type Query = (sql: string, params?: any[]) => Promise<{ rows: any[]; rowCount?: number | null }>;

export type ManualKind = "plan" | "credits";
export type ManualStatus = "en_attente" | "valide" | "refuse";

export type ManualPayment = {
  id: string;
  phone: string;
  kind: ManualKind;
  item: string;
  itemLabel: string;
  units: number;
  amountXof: number;
  payerPhone: string;
  txRef: string | null;
  status: ManualStatus;
  createdAt: number;
  decidedAt: number | null;
  decidedBy: string | null;
  note: string | null;
};

export type ManualQuote = { amountXof: number; label: string; units?: number };

export const DEFAULT_WAVE_PAY_LINK = "https://pay.wave.com/m/M_ci_kwfmSykm6_et/c/ci/";
const MAX_PENDING_PER_PHONE = 3;

const fromRow = (r: any): ManualPayment => ({
  id: r.id, phone: r.phone, kind: r.kind, item: r.item, itemLabel: r.item_label, units: Number(r.units || 0),
  amountXof: Number(r.amount_xof), payerPhone: r.payer_phone, txRef: r.tx_ref || null, status: r.status,
  createdAt: Number(r.created_at), decidedAt: r.decided_at ? Number(r.decided_at) : null,
  decidedBy: r.decided_by || null, note: r.note || null,
});

const clean = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);

/** Stockage : Postgres en production, mémoire pour les tests et le développement sans base. */
export class ManualPaymentStore {
  private mem = new Map<string, ManualPayment>();
  private memEnabled: boolean;
  constructor(private q?: Query, defaultEnabled = false) { this.memEnabled = defaultEnabled; }

  async init(defaultEnabled: boolean) {
    if (!this.q) return;
    await this.q(`
      CREATE TABLE IF NOT EXISTS manual_payments (
        id TEXT PRIMARY KEY, phone TEXT NOT NULL, kind TEXT NOT NULL, item TEXT NOT NULL, item_label TEXT NOT NULL,
        units INTEGER NOT NULL DEFAULT 0, amount_xof INTEGER NOT NULL, payer_phone TEXT NOT NULL, tx_ref TEXT,
        status TEXT NOT NULL DEFAULT 'en_attente', created_at BIGINT NOT NULL, decided_at BIGINT, decided_by TEXT, note TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_manual_payments_status ON manual_payments (status, created_at);
      CREATE INDEX IF NOT EXISTS idx_manual_payments_phone ON manual_payments (phone, created_at);
      CREATE TABLE IF NOT EXISTS manual_payment_settings (id INTEGER PRIMARY KEY, enabled BOOLEAN NOT NULL, updated_at BIGINT NOT NULL);
    `);
    await this.q("INSERT INTO manual_payment_settings (id, enabled, updated_at) VALUES (1, $1, $2) ON CONFLICT (id) DO NOTHING", [defaultEnabled, Date.now()]);
  }

  async isEnabled(): Promise<boolean> {
    if (!this.q) return this.memEnabled;
    const r = await this.q("SELECT enabled FROM manual_payment_settings WHERE id = 1");
    return Boolean(r.rows[0]?.enabled);
  }

  async setEnabled(enabled: boolean) {
    if (!this.q) { this.memEnabled = enabled; return; }
    await this.q(`INSERT INTO manual_payment_settings (id, enabled, updated_at) VALUES (1, $1, $2)
      ON CONFLICT (id) DO UPDATE SET enabled = $1, updated_at = $2`, [enabled, Date.now()]);
  }

  async create(p: ManualPayment) {
    if (!this.q) { this.mem.set(p.id, { ...p }); return; }
    await this.q(`INSERT INTO manual_payments (id, phone, kind, item, item_label, units, amount_xof, payer_phone, tx_ref, status, created_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'en_attente',$10)`,
      [p.id, p.phone, p.kind, p.item, p.itemLabel, p.units, p.amountXof, p.payerPhone, p.txRef, p.createdAt]);
  }

  async get(id: string): Promise<ManualPayment | null> {
    if (!this.q) return this.mem.has(id) ? { ...this.mem.get(id)! } : null;
    const r = await this.q("SELECT * FROM manual_payments WHERE id = $1", [id]);
    return r.rows[0] ? fromRow(r.rows[0]) : null;
  }

  async countPending(phone: string): Promise<number> {
    if (!this.q) return [...this.mem.values()].filter(p => p.phone === phone && p.status === "en_attente").length;
    const r = await this.q("SELECT COUNT(*)::int AS n FROM manual_payments WHERE phone = $1 AND status = 'en_attente'", [phone]);
    return Number(r.rows[0]?.n || 0);
  }

  async listForPhone(phone: string, limit = 5): Promise<ManualPayment[]> {
    if (!this.q) return [...this.mem.values()].filter(p => p.phone === phone).sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
    const r = await this.q("SELECT * FROM manual_payments WHERE phone = $1 ORDER BY created_at DESC LIMIT $2", [phone, limit]);
    return r.rows.map(fromRow);
  }

  async listAll(limit = 200): Promise<ManualPayment[]> {
    if (!this.q) return [...this.mem.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
    const r = await this.q("SELECT * FROM manual_payments ORDER BY (status = 'en_attente') DESC, created_at DESC LIMIT $1", [limit]);
    return r.rows.map(fromRow);
  }

  /** Passe une demande en attente à son état final, une seule fois. Renvoie null si elle n'était plus en attente. */
  async decide(id: string, status: "valide" | "refuse", by: string, note: string | null): Promise<ManualPayment | null> {
    const now = Date.now();
    if (!this.q) {
      const p = this.mem.get(id);
      if (!p || p.status !== "en_attente") return null;
      Object.assign(p, { status, decidedAt: now, decidedBy: by, note });
      return { ...p };
    }
    const r = await this.q(`UPDATE manual_payments SET status = $2, decided_at = $3, decided_by = $4, note = $5
      WHERE id = $1 AND status = 'en_attente' RETURNING *`, [id, status, now, by, note]);
    return r.rows[0] ? fromRow(r.rows[0]) : null;
  }

  /** Remet en attente une validation dont l'activation a échoué, pour pouvoir réessayer. */
  async undo(id: string) {
    if (!this.q) { const p = this.mem.get(id); if (p) Object.assign(p, { status: "en_attente", decidedAt: null, decidedBy: null, note: null }); return; }
    await this.q("UPDATE manual_payments SET status = 'en_attente', decided_at = NULL, decided_by = NULL, note = NULL WHERE id = $1", [id]);
  }
}

export async function registerManualPayments(app: Express, deps: {
  dbQuery?: Query;
  requireAuth: any;
  requireAdminAuth: any;
  /** Lien de paiement Wave marchand, sans montant (le montant est ajouté en paramètre ?amount=). */
  wavePayLink?: string;
  defaultEnabled?: boolean;
  /** Prix et libellé calculés côté serveur ; null si l'article n'existe pas. */
  quote: (kind: ManualKind, item: string) => Promise<ManualQuote | null>;
  /** Active le forfait ou crédite le pack. Une erreur remet la demande en attente. */
  fulfil: (p: ManualPayment) => Promise<void>;
  adminName?: (req: any) => string;
}) {
  const store = new ManualPaymentStore(deps.dbQuery, Boolean(deps.defaultEnabled));
  await store.init(Boolean(deps.defaultEnabled));
  const waveLink = (deps.wavePayLink || DEFAULT_WAVE_PAY_LINK).trim();
  const adminName = (req: any) => (deps.adminName ? deps.adminName(req) : "") || "admin";

  const view = (p: ManualPayment) => ({
    id: p.id, kind: p.kind, item: p.item, itemLabel: p.itemLabel, units: p.units, amountXof: p.amountXof,
    status: p.status, createdAt: p.createdAt, decidedAt: p.decidedAt, note: p.note,
  });

  // Public : l'application sait s'il faut proposer Wave + validation manuelle au lieu de Jèko.
  app.get("/api/payments/manual/mode", async (_req, res) => {
    res.json({ success: true, enabled: await store.isEnabled(), wavePayLink: waveLink });
  });

  // Le client déclare avoir payé. Le montant vient toujours du serveur, jamais de l'application.
  app.post("/api/payments/manual", deps.requireAuth, async (req: any, res) => {
    if (!(await store.isEnabled())) {
      return res.status(409).json({ success: false, message: "Le paiement par Wave avec validation n'est pas ouvert en ce moment." });
    }
    const kind = String(req.body?.kind || "") as ManualKind;
    const item = clean(req.body?.item, 60);
    if (kind !== "plan" && kind !== "credits") return res.status(400).json({ success: false, message: "Type d'achat inconnu." });
    const quote = await deps.quote(kind, item);
    if (!quote) return res.status(404).json({ success: false, message: "Cette offre n'existe plus. Rechargez la page." });
    const payerPhone = String(req.body?.payerPhone || "").replace(/\D/g, "");
    if (payerPhone.length < 8 || payerPhone.length > 15) {
      return res.status(400).json({ success: false, message: "Indiquez le numéro Wave qui a payé (ex : 0700000000)." });
    }
    const phone = String(req.session.phone);
    if ((await store.countPending(phone)) >= MAX_PENDING_PER_PHONE) {
      return res.status(429).json({ success: false, message: "Vous avez déjà des paiements en cours de vérification. Patientez, l'équipe les valide au plus vite." });
    }
    const p: ManualPayment = {
      id: `dgmn-${crypto.randomBytes(8).toString("hex")}`, phone, kind, item, itemLabel: quote.label, units: quote.units || 0,
      amountXof: quote.amountXof, payerPhone, txRef: clean(req.body?.txRef, 60) || null, status: "en_attente",
      createdAt: Date.now(), decidedAt: null, decidedBy: null, note: null,
    };
    await store.create(p);
    console.log(`[PAIEMENT MANUEL] Demande ${p.id} : ${p.itemLabel}, ${p.amountXof} F, à vérifier.`);
    res.json({ success: true, request: view(p) });
  });

  app.get("/api/payments/manual/mine", deps.requireAuth, async (req: any, res) => {
    res.json({ success: true, requests: (await store.listForPhone(String(req.session.phone))).map(view) });
  });

  // ---- Administration ----
  app.get("/api/admin/payments/manual", deps.requireAdminAuth, async (_req, res) => {
    const requests = await store.listAll();
    res.json({ success: true, enabled: await store.isEnabled(), wavePayLink: waveLink, pendingCount: requests.filter(r => r.status === "en_attente").length, requests });
  });

  app.put("/api/admin/payments/manual/mode", deps.requireAdminAuth, async (req, res) => {
    const enabled = req.body?.enabled === true;
    await store.setEnabled(enabled);
    console.log(`[PAIEMENT MANUEL] Mode ${enabled ? "activé" : "désactivé"}.`);
    res.json({ success: true, enabled });
  });

  app.post("/api/admin/payments/manual/:id/approve", deps.requireAdminAuth, async (req: any, res) => {
    const decided = await store.decide(String(req.params.id), "valide", adminName(req), null);
    if (!decided) return res.status(409).json({ success: false, message: "Cette demande a déjà été traitée." });
    try {
      await deps.fulfil(decided);
    } catch (err: any) {
      await store.undo(decided.id);
      console.error("[PAIEMENT MANUEL] Activation échouée:", err?.message);
      return res.status(500).json({ success: false, message: "L'activation a échoué. La demande reste en attente, réessayez." });
    }
    res.json({ success: true, request: decided });
  });

  app.post("/api/admin/payments/manual/:id/reject", deps.requireAdminAuth, async (req: any, res) => {
    const note = clean(req.body?.note, 200) || "Paiement non retrouvé sur Wave.";
    const decided = await store.decide(String(req.params.id), "refuse", adminName(req), note);
    if (!decided) return res.status(409).json({ success: false, message: "Cette demande a déjà été traitée." });
    res.json({ success: true, request: decided });
  });

  return { store };
}
