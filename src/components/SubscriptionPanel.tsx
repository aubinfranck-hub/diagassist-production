import React, { useEffect, useRef, useState } from "react";
import {
  Sparkles, ShieldCheck, Zap, Layers, ExternalLink, Check, Volume2,
  BookOpen, HelpCircle, AlertCircle, RefreshCw, Coins, Lock, Eye, EyeOff, Smartphone, Loader2
} from "lucide-react";
import { SubscriptionPlan } from "../types";
import AdminClientDashboard from "./AdminClientDashboard";
import ManualPayBox from "./payments/ManualPayBox";
import { ManualMode, fetchManualMode } from "./payments/manualPayment";

interface SubscriptionPanelProps {
  currentPlan: SubscriptionPlan;
  onPlanChange: (plan: SubscriptionPlan) => void;
  isAdmin?: boolean;
  isOwner?: boolean;
  onActivatePayg: () => void;
  onRequestActivation: (plan: SubscriptionPlan, amount: number) => void;
}

export default function SubscriptionPanel({ currentPlan, onPlanChange, onActivatePayg, onRequestActivation, isAdmin, isOwner }: SubscriptionPanelProps) {
  
  // State to hold the dynamically selected payment amount for Wave.
  // Aucune formule n'est présélectionnée par défaut : sans ça, "Lite" apparaissait déjà comme
  // "sélectionnée" avec le bloc de paiement prêt à débiter 6000F, avant tout choix du client.
  const [selectedAmount, setSelectedAmount] = useState<number | null>(null);
  const [requestSent, setRequestSent] = useState(false);

  // Paiement automatisé Jèko (Orange/Wave/MTN/Moov)
  const [paymentMethod, setPaymentMethod] = useState<"orange" | "wave" | "mtn" | "moov">("orange");
  const [payerPhone, setPayerPhone] = useState("");
  const [payStatus, setPayStatus] = useState<"idle" | "creating" | "waiting" | "success" | "error">("idle");
  const [payError, setPayError] = useState("");
  const pollIntervalRef = useRef<number | undefined>(undefined);

  useEffect(() => () => { if (pollIntervalRef.current) window.clearInterval(pollIntervalRef.current); }, []);

  // Paiement de secours (Wave + validation par l'équipe) quand le paiement automatique est en pause.
  const [manualMode, setManualMode] = useState<ManualMode>({ enabled: false, wavePayLink: "" });
  useEffect(() => { fetchManualMode().then(setManualMode); }, []);

  const planForAmount = (amount: number): SubscriptionPlan =>
    amount === 15000 ? "premium"
    : amount === 500 ? (isOwner ? "owner_week" : "payg_active")
    : "lite";

  const pollPaymentStatus = (reference: string, plan: SubscriptionPlan) => {
    const token = localStorage.getItem("auth_session_token");
    let attempts = 0;
    pollIntervalRef.current = window.setInterval(async () => {
      attempts += 1;
      if (attempts > 60) { // ~5 min (5s d'intervalle)
        // Sans cette sortie, le bouton restait bloqué sur « En attente de confirmation… ».
        window.clearInterval(pollIntervalRef.current);
        setPayStatus("error");
        setPayError("Pas encore de confirmation du paiement. Si vous avez été débité, votre forfait sera activé dès réception ; sinon, réessayez.");
        return;
      }
      try {
        const res = await fetch(`/api/payments/jeko/status/${encodeURIComponent(reference)}`, {
          headers: { Authorization: `Bearer ${token || ""}` },
        });
        const data = await res.json();
        if (data.success && data.status === "success") {
          window.clearInterval(pollIntervalRef.current);
          setPayStatus("success");
          onPlanChange(plan);
        } else if (data.success && data.status === "error") {
          window.clearInterval(pollIntervalRef.current);
          setPayStatus("error");
          setPayError("Le paiement a échoué ou a été annulé.");
        }
      } catch {
        // Erreur réseau ponctuelle : on retente au prochain tick plutôt que d'abandonner.
      }
    }, 5000);
  };

  const handlePayJeko = async (amount: number) => {
    setPayStatus("creating");
    setPayError("");
    try {
      const token = localStorage.getItem("auth_session_token");
      const plan = planForAmount(amount);
      const res = await fetch("/api/payments/jeko/create", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token || ""}` },
        body: JSON.stringify({ plan, paymentMethod, payerPhone: payerPhone || undefined }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Paiement impossible.");
      if (data.redirectUrl) window.open(data.redirectUrl, "_blank", "noopener,noreferrer");
      setPayStatus("waiting");
      pollPaymentStatus(data.reference, plan);
    } catch (e: any) {
      setPayStatus("error");
      setPayError(e.message || "Erreur réseau.");
    }
  };

  // Changement de mot de passe (self-service)
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwdLoading, setPwdLoading] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [pwdSuccess, setPwdSuccess] = useState(false);
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    setPwdSuccess(false);
    setPwdLoading(true);
    try {
      const token = localStorage.getItem("auth_session_token");
      const res = await fetch("/api/user/change-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token || ""}`,
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (data.success) {
        setPwdSuccess(true);
        setCurrentPassword("");
        setNewPassword("");
      } else {
        setPwdError(data.message || "Échec du changement de mot de passe.");
      }
    } catch {
      setPwdError("Erreur réseau.");
    } finally {
      setPwdLoading(false);
    }
  };

  // Dynamic Wave payment URL generator
  const getWavePaymentUrl = (amount: number) => {
    return `https://pay.wave.com/m/M_ci_kwfmSykm6_et/c/ci/?amount=${amount}`;
  };

  // Sélectionner une formule ne fait QUE la mettre en évidence — le paiement se fait ensuite
  // dans le bloc unique ci-dessous, pour éviter d'avoir deux endroits différents qui parlent
  // de paiement avec des montants potentiellement différents.
  const handleSelectPlan = (amount: number) => {
    setSelectedAmount(amount);
    setRequestSent(false);
  };

  const handlePayWithWave = (amount: number) => {
    window.open(getWavePaymentUrl(amount), "_blank");
  };

  const handleConfirmTransfer = (amount: number) => {
    // À 500F, le forfait diffère selon le profil : Pass 24h pour un mécanicien,
    // Pass Semaine pour un propriétaire de véhicule (usage occasionnel).
    const plan: SubscriptionPlan =
      amount === 15000 ? "premium"
      : amount === 500 ? (isOwner ? "owner_week" : "payg_active")
      : "lite";
    onRequestActivation(plan, amount);
    setRequestSent(true);
  };

  return (
    <div className="space-y-8 animate-fade-in">

      {/* Mon compte : changement de mot de passe (self-service) */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
          <Lock className="w-3.5 h-3.5 text-slate-400" />
          Mon compte : changer mon mot de passe
        </h3>
        <form onSubmit={handleChangePassword} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="relative">
            <input
              type={showCurrentPwd ? "text" : "password"}
              required
              placeholder="Mot de passe actuel"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full bg-slate-950 border border-white/[0.08] rounded-xl px-3 pr-9 py-2.5 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-red-500"
            />
            <button type="button" onClick={() => setShowCurrentPwd((v) => !v)} className="absolute inset-y-0 right-2.5 flex items-center text-slate-500 hover:text-slate-300 cursor-pointer">
              {showCurrentPwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
          <div className="relative">
            <input
              type={showNewPwd ? "text" : "password"}
              required
              minLength={6}
              placeholder="Nouveau mot de passe (min. 6 caractères)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full bg-slate-950 border border-white/[0.08] rounded-xl px-3 pr-9 py-2.5 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-red-500"
            />
            <button type="button" onClick={() => setShowNewPwd((v) => !v)} className="absolute inset-y-0 right-2.5 flex items-center text-slate-500 hover:text-slate-300 cursor-pointer">
              {showNewPwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
          <button
            type="submit"
            disabled={pwdLoading}
            className="sm:col-span-2 bg-slate-800 hover:bg-slate-700 border border-white/[0.08] text-white font-bold text-xs px-4 py-2.5 rounded-xl transition cursor-pointer disabled:opacity-50 whitespace-nowrap w-full"
          >
            {pwdLoading ? "..." : "Changer"}
          </button>
        </form>
        {pwdError && <p className="text-xs text-rose-400">{pwdError}</p>}
        {pwdSuccess && <p className="text-xs text-emerald-400">Mot de passe mis à jour avec succès.</p>}
      </div>

      {isAdmin ? (
        // Vue admin : tableau de bord complet (comptes, connexions, GPS, déconnexion,
        // paiements Jèko, base véhicules), sans les informations de paiement Wave qui ne
        // concernent que les clients.
        <AdminClientDashboard />
      ) : (
        <>
      {/* Banner indicating currently active plan */}
      <div className="premium-glass-card rounded-3xl p-6 md:p-8 shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-red-600/5 rounded-full blur-3xl pointer-events-none"></div>
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 relative">
          <div>
            <span className="text-xs text-slate-400 font-mono font-bold uppercase tracking-wider">État actuel du compte</span>
            <h2 className="text-2xl font-display font-black text-white mt-1.5 flex items-center flex-wrap gap-2.5">
              Plan Actuel : 
              {currentPlan === "free_trial" && (
                <span className="text-red-500 bg-red-600/10 border border-red-500/20 px-4 py-1.5 rounded-xl text-xs md:text-sm font-black uppercase tracking-wider flex items-center gap-1.5">
                  <ShieldCheck className="w-4.5 h-4.5" /> Essai Gratuit 72h (1 diagnostic/jour)
                </span>
              )}
              {currentPlan === "free_expired" && (
                <span className="text-rose-500 bg-rose-500/10 border border-rose-500/20 px-4 py-1.5 rounded-xl text-xs md:text-sm font-black uppercase tracking-wider flex items-center gap-1.5 animate-pulse">
                  <AlertCircle className="w-4.5 h-4.5" /> Essai de 72h Expiré
                </span>
              )}
              {currentPlan === "payg_active" && (
                <span className="text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-4 py-1.5 rounded-xl text-xs md:text-sm font-black uppercase tracking-wider flex items-center gap-1.5">
                  <Zap className="w-4.5 h-4.5" /> Pass 24h Actif (À l'usage)
                </span>
              )}
              {currentPlan === "lite" && (
                <span className="text-sky-400 bg-sky-400/10 border border-sky-400/20 px-4 py-1.5 rounded-xl text-xs md:text-sm font-black uppercase tracking-wider flex items-center gap-1.5">
                  <Layers className="w-4.5 h-4.5" /> Formule LITE Active
                </span>
              )}
              {currentPlan === "premium" && (
                <span className="text-red-400 bg-red-600/10 border border-red-500/20 px-4 py-1.5 rounded-xl text-xs md:text-sm font-black uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-4.5 h-4.5" /> Formule PREMIUM Active
                </span>
              )}
            </h2>
            <p className="text-sm text-slate-300 mt-3 leading-relaxed">
              {currentPlan === "free_trial" && "Vous bénéficiez d'un diagnostic gratuit par jour pendant vos 72 premières heures de test."}
              {currentPlan === "free_expired" && "Votre période d'essai gratuit de 72 heures est terminée. Veuillez prendre un pass 24h à l'usage ou vous abonner pour continuer à diagnostiquer vos pannes."}
              {currentPlan === "payg_active" && "Votre pass d'accès à l'usage de 500 F CFA est actif. Il expirera dans 24 heures."}
              {currentPlan === "lite" && "Vous bénéficiez d'un accès normal illimité à l'analyse de panne standard et aux guides de réparation."}
              {currentPlan === "premium" && "Accès illimité ! Explications audio TTS de haute qualité et fiches techniques approfondies incluses."}
            </p>
          </div>
 
          {/* Statut de la demande d'activation en attente, le cas échéant */}
          {requestSent && (
            <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-2xl p-4 w-full md:w-auto text-emerald-300 text-xs font-bold flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>Demande envoyée — activation sous vérification manuelle du paiement.</span>
            </div>
          )}
        </div>
      </div>
 
      {/* Official Tiers Layout */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">

        {/* Tier 1 : Pass 24h (mécaniciens) ou Pass Semaine (propriétaires) — même prix, durée adaptée à l'usage */}
        <div className={`premium-glass-card rounded-3xl p-6 md:p-8 flex flex-col justify-between shadow-2xl relative overflow-hidden transition-all duration-300 ${selectedAmount === 500 ? "border-2 border-emerald-400/50 bg-slate-900/85" : "border border-white/[0.05]"}`}>
          <div>
            <span className="text-xs text-slate-400 font-mono font-black uppercase tracking-wider block mb-1">Palier 1</span>
            <h3 className="text-xl font-display font-black text-white flex items-center gap-1.5">
              {isOwner ? "Pass Semaine" : "Forfait Jour"}
            </h3>

            <div className="my-5">
              <div className="text-xs text-slate-400">Accès à l'usage :</div>
              <div className="text-3xl font-display font-extrabold text-emerald-400">
                <span className="whitespace-nowrap">500 F CFA <span className="text-sm font-normal text-slate-500">/ {isOwner ? "semaine" : "24h"}</span></span>
              </div>
              <div className="text-xs text-slate-400 mt-1.5 font-medium">
                {isOwner ? "15 diagnostics pendant 7 jours" : "Diagnostics illimités pendant 24 heures"}
              </div>
            </div>

            <ul className="space-y-3.5 text-sm text-slate-300 mt-6 border-t border-white/[0.05] pt-4">
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{isOwner ? "15 diagnostics sur 7 jours" : "Diagnostics illimités 24h"}</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{isOwner ? "Accès aux mécaniciens agréés" : "Activation immédiate"}</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Sans engagement</span>
              </li>
              <li className="flex items-center gap-2 text-slate-500 line-through">
                <Volume2 className="w-4 h-4 shrink-0" />
                <span>Explications vocales audio</span>
              </li>
            </ul>
          </div>

          <div className="mt-8 pt-4 border-t border-white/[0.05]">
            <button
              onClick={() => handleSelectPlan(500)}
              className={`w-full font-black text-sm py-4 px-4 rounded-xl transition duration-150 flex items-center justify-center gap-2 cursor-pointer uppercase tracking-wider shadow-md ${
                selectedAmount === 500 ? "bg-emerald-400 text-slate-950 ring-2 ring-emerald-300" : "bg-emerald-500 hover:bg-emerald-600 text-slate-950"
              }`}
            >
              {selectedAmount === 500 ? <Check className="w-4 h-4" /> : null}
              <span>{selectedAmount === 500 ? "Formule sélectionnée" : (isOwner ? "Choisir le Pass Semaine (500F)" : "Choisir le Pass Jour (500F)")}</span>
            </button>
          </div>
        </div>

        {/* Tier 2: Lite */}
        <div className={`premium-glass-card rounded-3xl p-6 md:p-8 flex flex-col justify-between shadow-2xl relative overflow-hidden transition-all duration-300 ${selectedAmount === 6000 ? "border-2 border-sky-400/50 bg-slate-900/85" : "border border-white/[0.05]"}`}>
          <div>
            <span className="text-xs text-slate-400 font-mono font-black uppercase tracking-wider block mb-1">Palier 2</span>
            <h3 className="text-xl font-display font-black text-white flex items-center gap-1.5">
              Formule LITE
            </h3>
 
            <div className="my-5">
              <div className="text-xs text-slate-400">Abonnement mensuel :</div>
              <div className="text-3xl font-display font-extrabold text-sky-400"><span className="whitespace-nowrap">6 000 F CFA <span className="text-sm font-normal text-slate-500">/ mois</span></span></div>
              <div className="text-xs text-slate-400 mt-1.5 font-medium">
                Diagnostics complets normaux illimités
              </div>
            </div>
 
             <ul className="space-y-3.5 text-sm text-slate-300 mt-6 border-t border-white/[0.05] pt-4">
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-sky-400 shrink-0" />
                <span>Analyses de pannes illimitées</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-sky-400 shrink-0" />
                <span>Guide de réparation étape par étape</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-sky-400 shrink-0" />
                <span>Identification des codes défaut OBD</span>
              </li>
              <li className="flex items-center gap-2 text-slate-500 line-through">
                <Volume2 className="w-4 h-4 shrink-0" />
                <span>Explications vocales audio</span>
              </li>
              <li className="flex items-center gap-2 text-slate-500 line-through">
                <BookOpen className="w-4 h-4 shrink-0" />
                <span>Fiche technique approfondie</span>
              </li>
            </ul>
          </div>
 
          <div className="mt-8 pt-4 border-t border-white/[0.05]">
            <button
              onClick={() => handleSelectPlan(6000)}
              className={`w-full font-black text-sm py-4 px-4 rounded-xl transition duration-150 flex items-center justify-center gap-2 cursor-pointer uppercase tracking-wider shadow-md ${
                selectedAmount === 6000 ? "bg-sky-400 text-slate-950 ring-2 ring-sky-300" : "bg-sky-500 hover:bg-sky-600 text-slate-950"
              }`}
            >
              {selectedAmount === 6000 ? <Check className="w-4 h-4" /> : null}
              <span>{selectedAmount === 6000 ? "Formule sélectionnée" : "Choisir Lite (6 000F)"}</span>
            </button>
          </div>
        </div>
 
        {/* Tier 3: Premium */}
        {/* Pas de overflow-hidden ici (contrairement aux deux autres cartes) : le badge "Recommandé"
            dépasse volontairement en haut de la carte (-top-3) pour rester lisible — avec
            overflow-hidden, ce badge était rogné/coupé par le bord arrondi de la carte. */}
        <div className={`premium-glass-card rounded-3xl p-6 md:p-8 flex flex-col justify-between shadow-2xl relative transition-all duration-300 ${selectedAmount === 15000 ? "border-2 border-red-500 bg-slate-900/85" : "border-2 border-red-600/40"}`}>
          <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-red-600 text-white text-[10px] font-black px-4.5 py-1.5 rounded-full uppercase tracking-widest border border-red-500/20 shadow-lg">
            Recommandé
          </div>
 
          <div className="pt-3">
            <span className="text-xs text-slate-400 font-mono font-black uppercase tracking-wider block mb-1">Palier 3</span>
            <h3 className="text-xl font-display font-black text-white flex items-center gap-1.5">
              Formule PREMIUM
            </h3>
 
            <div className="my-5">
              <div className="text-xs text-slate-400">Abonnement expert :</div>
              <div className="text-3xl font-display font-extrabold text-red-500"><span className="whitespace-nowrap">15 000 F CFA <span className="text-sm font-normal text-slate-500">/ mois</span></span></div>
              <div className="text-xs text-red-400 font-bold flex items-center gap-1 mt-1.5">
                <Sparkles className="w-4 h-4" /> Fonctionnalités ultimes incluses
              </div>
            </div>
 
            <ul className="space-y-3.5 text-sm text-slate-300 mt-6 border-t border-white/[0.05] pt-4">
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-red-500 shrink-0" />
                <span>Tout en texte et <strong>AUDIO</strong></span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-red-500 shrink-0" />
                <span>
                  <strong>Fiche technique</strong> approfondie
                </span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-red-500 shrink-0" />
                <span>Analyses & dialogues illimités</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-red-500 shrink-0" />
                <span>Reconnaissance multimédia ultra-précise</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-red-500 shrink-0" />
                <span>Support diagnostic prioritaire 24h/7j</span>
              </li>
            </ul>
          </div>
 
          <div className="mt-8 pt-4 border-t border-white/[0.05]">
            <button
              onClick={() => handleSelectPlan(15000)}
              className={`w-full font-black text-sm py-4 px-4 rounded-xl transition duration-150 flex items-center justify-center gap-2.5 cursor-pointer uppercase tracking-wider ${
                selectedAmount === 15000
                  ? "bg-red-500 text-white ring-2 ring-red-300 shadow-lg shadow-red-600/20"
                  : "bg-gradient-to-r from-red-600 to-red-800 hover:from-red-500 hover:to-red-700 text-white shadow-lg shadow-red-600/10 glow-btn"
              }`}
            >
              {selectedAmount === 15000 ? <Check className="w-4 h-4" /> : <Sparkles className="w-4 h-4 fill-current text-white" />}
              <span>{selectedAmount === 15000 ? "Formule sélectionnée" : "Choisir Premium (15 000F)"}</span>
            </button>
          </div>
        </div>
 
      </div>
 
      {/* Bloc de paiement UNIQUE — reflète la formule choisie ci-dessus */}
      <div className="bg-red-600/10 border border-red-500/20 rounded-3xl p-6 md:p-8 flex gap-5 items-start animate-fade-in relative overflow-hidden">
        <div className="absolute top-0 right-0 w-32 h-32 bg-red-600/[0.03] rounded-full blur-2xl pointer-events-none" />
        <div className="p-3 bg-red-600/10 text-red-500 rounded-xl shrink-0 border border-red-500/10">
          <Zap className="w-7 h-7 animate-pulse" />
        </div>
        <div className="space-y-4 relative w-full">
          {selectedAmount === null ? (
            <p className="text-sm text-slate-300 font-medium">
              👆 Choisissez une formule ci-dessus pour continuer le paiement.
            </p>
          ) : (
          <>
          <div>
            <span className="font-display font-black text-red-400 block text-base uppercase tracking-wide">
              Finaliser l'abonnement {selectedAmount === 15000 ? "Premium" : selectedAmount === 500 ? (isOwner ? "Pass Semaine" : "Forfait Jour") : "Lite"}
            </span>
            <span className="text-xs text-slate-400 font-mono">{selectedAmount.toLocaleString("fr-FR")} F CFA — {manualMode.enabled ? "paiement Wave vérifié par l'équipe" : "paiement Mobile Money automatique"}</span>
          </div>

          {manualMode.enabled && payStatus !== "success" ? (
            <ManualPayBox
              kind="plan"
              item={planForAmount(selectedAmount)}
              amount={selectedAmount}
              label={selectedAmount === 15000 ? "Premium" : selectedAmount === 500 ? (isOwner ? "Pass Semaine" : "Forfait Jour") : "Lite"}
              wavePayLink={manualMode.wavePayLink}
            />
          ) : payStatus === "success" ? (
            <div className="flex items-center gap-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-4 text-emerald-300 text-sm font-bold">
              <Check className="w-5 h-5 shrink-0" />
              <span>Paiement confirmé — votre forfait est activé !</span>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {([
                  { id: "orange", label: "Orange Money" },
                  { id: "wave", label: "Wave" },
                  { id: "mtn", label: "MTN MoMo" },
                  { id: "moov", label: "Moov Money" },
                ] as const).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id)}
                    className={`text-xs font-bold py-2.5 px-2 rounded-xl border transition cursor-pointer ${
                      paymentMethod === m.id
                        ? "bg-red-600 border-red-500 text-white"
                        : "bg-slate-950/60 border-white/[0.08] text-slate-300 hover:border-white/20"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Smartphone className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  placeholder="Numéro à débiter (ex: 0700000000)"
                  value={payerPhone}
                  onChange={(e) => setPayerPhone(e.target.value)}
                  className="w-full bg-slate-950/60 border border-white/[0.08] rounded-xl pl-10 pr-3 py-3 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-red-500"
                />
              </div>

              <button
                onClick={() => handlePayJeko(selectedAmount)}
                disabled={payStatus === "creating" || payStatus === "waiting"}
                className="w-full bg-red-600 hover:bg-red-700 text-white font-black text-xs py-3.5 px-4 rounded-xl transition flex items-center justify-center gap-2 cursor-pointer uppercase tracking-wider shadow disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {payStatus === "creating" || payStatus === "waiting" ? <Loader2 className="w-4.5 h-4.5 animate-spin" /> : <ExternalLink className="w-4.5 h-4.5" />}
                <span>
                  {payStatus === "creating" && "Initialisation…"}
                  {payStatus === "waiting" && "En attente de confirmation…"}
                  {(payStatus === "idle" || payStatus === "error") && `Payer ${selectedAmount}F maintenant`}
                </span>
              </button>

              {payStatus === "waiting" && (
                <p className="text-xs text-slate-400 text-center">
                  Validez le paiement sur votre téléphone (ou la page qui s'est ouverte). L'activation est automatique dès confirmation.
                </p>
              )}
              {payStatus === "error" && payError && (
                <p className="text-xs text-rose-400 text-center">{payError}</p>
              )}
            </>
          )}

          {!manualMode.enabled && <details className="text-xs text-slate-500">
            <summary className="cursor-pointer hover:text-slate-400">Le paiement en ligne ne fonctionne pas ? Payer via Wave manuellement</summary>
            <div className="mt-3 space-y-3">
              <button
                onClick={() => handlePayWithWave(selectedAmount)}
                className="w-full bg-slate-900 hover:bg-slate-850 border border-white/[0.08] text-white font-black text-xs py-3 px-4 rounded-xl transition flex items-center justify-center gap-2 cursor-pointer uppercase tracking-wider"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Ouvrir Wave — Payer {selectedAmount}F</span>
              </button>
              <button
                onClick={() => handleConfirmTransfer(selectedAmount)}
                disabled={requestSent}
                className="w-full bg-slate-900 hover:bg-slate-850 border border-white/[0.08] text-emerald-400 hover:text-emerald-300 font-black text-xs py-3 px-4 rounded-xl transition flex items-center justify-center gap-2 cursor-pointer uppercase tracking-wider disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Check className="w-4 h-4" />
                <span>{requestSent ? "Demande envoyée ✓" : "J'ai payé par virement — Confirmer"}</span>
              </button>
            </div>
          </details>}
          </>
          )}
        </div>
      </div>
        </>
      )}

    </div>
  );
}
