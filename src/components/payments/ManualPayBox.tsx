import React, { useEffect, useState } from "react";
import { Check, Clock, ExternalLink, Loader2, XCircle } from "lucide-react";
import { ManualRequest, fetchMyManualRequests, submitManualPayment, waveUrl } from "./manualPayment";

/**
 * Paiement de secours : 1) payer sur Wave, 2) indiquer le numéro qui a payé, 3) envoyer.
 * L'équipe vérifie l'arrivée de l'argent sur Wave puis active l'achat. Rien n'est activé avant.
 */
export default function ManualPayBox({ kind, item, amount, label, wavePayLink, onRequested }: {
  kind: "plan" | "credits"; item: string; amount: number; label: string; wavePayLink: string; onRequested?: (r: ManualRequest) => void;
}) {
  const [payerPhone, setPayerPhone] = useState("");
  const [txRef, setTxRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [last, setLast] = useState<ManualRequest | null>(null);

  // Dernière demande pour cet article : le client retrouve son statut s'il revient plus tard.
  useEffect(() => {
    let live = true;
    setLast(null); setError("");
    fetchMyManualRequests().then(list => { if (live) setLast(list.find(r => r.kind === kind && r.item === item) || null); });
    return () => { live = false; };
  }, [kind, item]);

  const send = async () => {
    setBusy(true); setError("");
    try {
      const r = await submitManualPayment({ kind, item, payerPhone, txRef: txRef || undefined });
      setLast(r); onRequested?.(r);
    } catch (e: any) { setError(e.message); }
    setBusy(false);
  };

  if (last?.status === "en_attente") {
    return (
      <div className="flex gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100" data-testid="manual-pending">
        <Clock className="w-5 h-5 shrink-0 text-amber-400" />
        <span>Paiement de {amount.toLocaleString("fr-FR")} F déclaré pour « {last.itemLabel} ». L'équipe DiagAssist vérifie la réception sur Wave et active votre achat. Vous pouvez fermer cette page.</span>
      </div>
    );
  }

  return (
    <div className="space-y-3 text-left" data-testid="manual-pay">
      <p className="text-xs text-slate-300">
        Le paiement automatique est en pause chez notre prestataire. Payez par Wave, puis déclarez votre paiement : l'équipe le vérifie et active « {label} ».
      </p>
      {last?.status === "valide" && (
        <p className="flex items-center gap-2 text-xs text-emerald-300"><Check className="w-4 h-4" /> Votre dernier paiement pour cette offre a été validé.</p>
      )}
      {last?.status === "refuse" && (
        <p className="flex items-center gap-2 text-xs text-rose-300"><XCircle className="w-4 h-4" /> Dernier paiement non retrouvé{last.note ? ` : ${last.note}` : ""}. Contactez-nous sur WhatsApp si vous avez bien payé.</p>
      )}
      <a href={waveUrl(wavePayLink, amount)} target="_blank" rel="noopener noreferrer"
        className="w-full flex items-center justify-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-black text-xs py-3 uppercase tracking-wider">
        <ExternalLink className="w-4 h-4" /> 1. Payer {amount.toLocaleString("fr-FR")} F avec Wave
      </a>
      <input type="tel" inputMode="tel" value={payerPhone} onChange={e => setPayerPhone(e.target.value)} placeholder="2. Numéro Wave qui a payé (ex : 0700000000)"
        className="w-full bg-slate-950/60 border border-white/[0.08] rounded-xl px-3 py-3 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-sky-400" />
      <input value={txRef} onChange={e => setTxRef(e.target.value)} placeholder="Référence de la transaction Wave (facultatif)"
        className="w-full bg-slate-950/60 border border-white/[0.08] rounded-xl px-3 py-3 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-sky-400" />
      <button onClick={send} disabled={busy || payerPhone.replace(/\D/g, "").length < 8} data-testid="manual-submit"
        className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs py-3 uppercase tracking-wider disabled:opacity-50 disabled:cursor-not-allowed">
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} 3. J'ai payé, envoyer pour vérification
      </button>
      {error && <p className="text-xs text-rose-400 text-center">{error}</p>}
    </div>
  );
}
