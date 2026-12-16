import React, { useEffect, useState } from "react";
import { Wallet, Check, X, RefreshCw } from "lucide-react";

type Req = {
  id: string; phone: string; kind: "plan" | "credits"; itemLabel: string; amountXof: number; payerPhone: string;
  txRef: string | null; status: "en_attente" | "valide" | "refuse"; createdAt: number; decidedAt: number | null; note: string | null;
};

const headers = () => ({ "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("auth_session_token") || ""}` });
const when = (t: number) => new Date(t).toLocaleString("fr-FR", { timeZone: "Africa/Abidjan", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/**
 * Paiement de secours (panne Jèko) : bascule du mode et validation des paiements Wave déclarés.
 * Validez seulement après avoir vu l'argent arriver sur le compte Wave marchand.
 */
export default function ManualPaymentsAdmin() {
  const [enabled, setEnabled] = useState(false);
  const [requests, setRequests] = useState<Req[]>([]);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showDone, setShowDone] = useState(false);

  const load = async () => {
    try {
      const d = await (await fetch("/api/admin/payments/manual", { headers: headers() })).json();
      if (d.success) { setEnabled(d.enabled); setRequests(d.requests); }
      else setMsg({ ok: false, text: d.message || "Lecture impossible." });
    } catch { setMsg({ ok: false, text: "Lecture des paiements Wave impossible." }); }
  };
  useEffect(() => { load(); }, []);

  const call = async (key: string, url: string, method: string, body?: any, okText?: string) => {
    setBusy(key); setMsg(null);
    try {
      const d = await (await fetch(url, { method, headers: headers(), body: body ? JSON.stringify(body) : undefined })).json();
      setMsg(d.success ? (okText ? { ok: true, text: okText } : null) : { ok: false, text: d.message || "Action impossible." });
      await load();
    } catch { setMsg({ ok: false, text: "Erreur réseau." }); }
    setBusy("");
  };

  const pending = requests.filter(r => r.status === "en_attente");
  const done = requests.filter(r => r.status !== "en_attente");

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4" data-testid="manual-payments-admin">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h3 className="text-sm font-bold uppercase tracking-wider text-slate-200 flex items-center gap-2">
          <Wallet className="w-4 h-4 text-sky-400" />
          Paiements Wave à valider ({pending.length})
        </h3>
        <div className="flex items-center gap-2">
          <button onClick={load} className="p-2 rounded-lg bg-white/5 hover:bg-white/10" aria-label="Actualiser"><RefreshCw className="w-3.5 h-3.5" /></button>
          <button
            disabled={busy === "mode"}
            onClick={() => call("mode", "/api/admin/payments/manual/mode", "PUT", { enabled: !enabled }, !enabled ? "Paiement Wave avec validation activé pour les clients." : "Paiement Wave avec validation désactivé : retour au paiement automatique.")}
            className={`px-3 py-2 rounded-lg text-xs font-extrabold ${enabled ? "bg-sky-600 text-white" : "bg-white/10 text-slate-200"}`}>
            {enabled ? "Mode Wave : activé (désactiver)" : "Mode Wave : désactivé (activer)"}
          </button>
        </div>
      </div>
      <p className="text-xs text-slate-500">
        Quand ce mode est activé, les abonnements et les packs de diagnostics se paient par votre lien Wave, puis vous validez ici.
        Validez seulement après avoir vu le montant arriver sur Wave depuis le numéro indiqué.
      </p>
      {msg && <p className={`text-xs ${msg.ok ? "text-emerald-300" : "text-rose-300"}`}>{msg.text}</p>}

      {pending.length === 0 ? (
        <p className="text-xs text-slate-500">Aucun paiement en attente.</p>
      ) : (
        <div className="space-y-2">
          {pending.map(r => (
            <div key={r.id} className="rounded-xl border border-white/10 bg-slate-950/50 p-3 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
              <div className="text-xs text-slate-300 space-y-0.5">
                <div className="font-bold text-white">{r.itemLabel} · {r.amountXof.toLocaleString("fr-FR")} F</div>
                <div>Compte : {r.phone} · Wave payé depuis : <strong>{r.payerPhone}</strong>{r.txRef ? ` · Réf. ${r.txRef}` : ""}</div>
                <div className="text-slate-500">Déclaré le {when(r.createdAt)}</div>
              </div>
              <div className="flex gap-2 shrink-0">
                <button disabled={!!busy} onClick={() => call(r.id, `/api/admin/payments/manual/${encodeURIComponent(r.id)}/approve`, "POST", undefined, `${r.itemLabel} activé pour ${r.phone}.`)}
                  className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-1 disabled:opacity-50">
                  <Check className="w-3.5 h-3.5" /> Valider
                </button>
                <button disabled={!!busy} onClick={() => {
                  const note = window.prompt("Motif du refus (visible par le client) :", "Paiement non retrouvé sur Wave.");
                  if (note !== null) call(r.id, `/api/admin/payments/manual/${encodeURIComponent(r.id)}/reject`, "POST", { note }, "Demande refusée.");
                }} className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-extrabold flex items-center gap-1 disabled:opacity-50">
                  <X className="w-3.5 h-3.5" /> Refuser
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {done.length > 0 && (
        <div>
          <button onClick={() => setShowDone(v => !v)} className="text-xs text-slate-400 underline">{showDone ? "Masquer" : "Voir"} l'historique ({done.length})</button>
          {showDone && (
            <ul className="mt-2 space-y-1 text-xs text-slate-400">
              {done.map(r => (
                <li key={r.id}>{r.status === "valide" ? "✓ Validé" : "✗ Refusé"} · {r.itemLabel} · {r.amountXof.toLocaleString("fr-FR")} F · {r.phone} · {r.decidedAt ? when(r.decidedAt) : ""}{r.note ? ` · ${r.note}` : ""}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
