import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { VinResolution } from "../modules/vehicle/vinResolver";
import { HpWebCatalog } from "./HpWebCatalog";
import type { VehicleContext } from "../modules/vehicle/vehicleContext";

const HP_WEB = "https://fr.hp-web.in/";
const fields: [keyof VehicleContext, string][] = [
  ["generation", "Génération"], ["engine", "Moteur"], ["fuel", "Carburant"],
  ["displacement", "Cylindrée"], ["power", "Puissance"], ["transmission", "Transmission"],
];
const messages: Partial<Record<VinResolution["status"], string>> = {
  matched: "Véhicule confirmé par HP-Web. L’ouverture du catalogue requiert votre propre accès.",
  decoded: "Identification de base vPIC. Confirmez la version et l’équipement sur le véhicule.",
  partial: "Identification partielle. Vérifiez le VIN et la carte grise.",
  not_found: "Véhicule non identifié. Vérifiez le VIN et la carte grise.",
  unavailable: "Recherche momentanément indisponible. Réessayez.",
};

export default function VehicleVinCard({ hpWebAccount }: { hpWebAccount?: string }) {
  const id = useId();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<VinResolution>();
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (request.current) return;
    setResult(undefined);
    setError("");
    const vin = value.trim().toUpperCase();
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) {
      setError("Saisissez les 17 caractères du VIN, sans I, O ni Q.");
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    try {
      const token = localStorage.getItem("auth_session_token");
      if (!token) { setError("Reconnectez-vous pour rechercher ce VIN."); return; }
      const response = await fetch("/api/vehicle/vin", {
        method: "POST", signal: controller.signal,
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ vin }),
      });
      if (response.status === 401) { setError("Session expirée. Reconnectez-vous."); return; }
      if (response.status === 429) { setError("Trop de recherches VIN. Réessayez dans un instant."); return; }
      if (!response.ok) { setError("Recherche VIN indisponible. Réessayez dans un instant."); return; }
      const data: VinResolution = await response.json();
      setResult(data);
    } catch {
      setError("Recherche interrompue. Vérifiez votre connexion et réessayez.");
    } finally {
      window.clearTimeout(timeout);
      request.current = null;
      setBusy(false);
    }
  }

  const vehicle = result?.results?.[0];
  const isHp = result?.status === "matched" && result.source === "hp_web";
  const href = isHp ? vehicle?.catalogUrl : undefined;
  const vinForm = (
    <section aria-labelledby={id + "-title"} className="premium-glass-card mb-6 rounded-2xl border border-white/10 p-4 text-slate-100 print:hidden">
      <h2 id={id + "-title"} className="font-bold">Identifier le véhicule par VIN</h2>
      <p className="mt-1 text-sm text-slate-400">Consultez les données disponibles, sans passer par le chat IA.</p>
      <form onSubmit={submit} className="mt-3 flex flex-wrap gap-2">
        <label htmlFor={id + "-vin"} className="sr-only">VIN (17 caractères)</label>
        <input id={id + "-vin"} value={value} onChange={e => { setValue(e.target.value.toUpperCase()); setResult(undefined); setError(""); }}
          disabled={busy} placeholder="VIN (17 caractères)" autoComplete="off" spellCheck={false}
          className="min-w-0 flex-1 rounded-xl border border-slate-600 bg-slate-900 px-3 py-2 font-mono" />
        <button disabled={busy} className="rounded-xl bg-red-700 px-4 py-2 font-semibold text-white disabled:opacity-60">
          {busy ? "Recherche…" : "Rechercher"}
        </button>
      </form>
      <div aria-live="polite" aria-busy={busy}>
        {error && <p className="mt-3 text-sm text-red-300">{error}</p>}
        {result && <div className="mt-4 space-y-2">
          {vehicle && <>
            <h3 className="font-semibold">{[vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(" ")}</h3>
            <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
              {fields.map(([key, label]) => {
                const field = vehicle[key];
                return (typeof field === "string" || typeof field === "number") && field
                  ? <div key={key}><dt className="inline text-slate-400">{label} : </dt><dd className="inline">{field}</dd></div> : null;
              })}
            </dl>
          </>}
          <p className="text-sm text-slate-300">{messages[result.status] ?? "Résultat inconnu."}</p>
          {hpWebAccount && vehicle && <a href={href || HP_WEB} target="_blank" rel="noreferrer noopener" className="inline-block text-sm font-semibold text-red-300 underline">
            {href ? "Ouvrir la fiche HP-Web" : "Ouvrir le catalogue HP-Web (recherche manuelle)"}
          </a>}
        </div>}
      </div>
    </section>
  );
  return hpWebAccount ? <>
    <HpWebCatalog prefill={vehicle} account={hpWebAccount} />
    <details className="rounded-2xl bg-slate-950 text-slate-100"><summary className="cursor-pointer px-4 py-3 font-semibold">Identifier le véhicule par VIN (facultatif)</summary>{vinForm}</details>
  </> : vinForm;
}
