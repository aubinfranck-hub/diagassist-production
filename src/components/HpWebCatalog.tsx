import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { VehicleContext } from "../modules/vehicle/vehicleContext";
import type { CatalogVehicle } from "../modules/vehicle/hpwebCatalog";
import { filterHpWebDocuments } from "../modules/vehicle/hpwebDocuments";
import { hpDocumentCategories, hpWebQuestions } from "../modules/vehicle/hpwebCategories";

import { officialHpWebFallback, verifiedHpWebDemo } from "../modules/vehicle/hpwebVerified";

import { HpWebBrowserCatalog } from "./HpWebBrowserCatalog";
import HpWebViewer from "./HpWebViewer";
const officialCars = "https://fr.hp-web.in/touch/site/layout/makesOverview";
const fields = [
  ["make", "Marque", 40, "Hyundai"], ["model", "Modèle", 60, "Sonata"],
  ["year", "Année", 4, "2015"], ["engine", "Moteur (facultatif)", 60, "2.4 essence"],
] as const;
const label = (v: CatalogVehicle) => [v.make, v.model, v.generation, v.year, v.engine, v.displacement, v.fuel].filter(Boolean).join(" · ");

export function HpWebCatalog({ prefill }: { prefill?: VehicleContext }) {
  const id = useId();
  const [input, setInput] = useState({ make: "", model: "", year: "", engine: "" });
  const [rows, setRows] = useState<CatalogVehicle[]>();
  const [active, setActive] = useState<number>();
  const [filter, setFilter] = useState("");
  const [category, setCategory] = useState("");
  const [shortcut, setShortcut] = useState<(typeof hpWebQuestions)[number]>();
  const [error, setError] = useState("");
  const [nativeUrl, setNativeUrl] = useState<string>();
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const selected = active === undefined ? undefined : rows?.[active];

  function clear() { setRows(undefined); setNativeUrl(undefined); setActive(undefined); setFilter(""); setCategory(shortcut?.category || ""); setError(""); }
  async function search(question = shortcut) {
    if (request.current) return;
    clear();
    setCategory(question?.category || "");
    const native = officialHpWebFallback(input);
    setNativeUrl(native.catalogUrl);
    function showNative() {
      if (native.variants.length) setRows(native.variants);
      setError(native.variants.length
        ? "Lien déjà vérifié dans HP-Web. Confirmez la variante et l’équipement avant d’ouvrir le schéma."
        : "Continuez dans le catalogue HP-Web avec votre accès : choisissez le moteur et l’équipement exacts.");
    }
    const token = localStorage.getItem("auth_session_token");
    if (!token) { setError("Reconnectez-vous pour rechercher dans HP-Web."); return; }
    const controller = new AbortController();
    request.current = controller;
    const timer = window.setTimeout(() => controller.abort(), 12000);
    setBusy(true);
    try {
      const res = await fetch("/api/vehicle/hp-web/search", {
        method: "POST", signal: controller.signal,
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify(input),
      });
      if (res.status === 401) { setError("Session expirée. Reconnectez-vous."); return; }
      if (res.status === 429) { setError("Trop de recherches. Réessayez dans un instant."); return; }
      if (!res.ok) { showNative(); return; }
      const data = await res.json() as { results?: CatalogVehicle[] };
      if (!Array.isArray(data.results)) throw new Error();
      if (!data.results.length && native.catalogUrl) showNative();
      else setRows(data.results);
    } catch {
      showNative();
    } finally {
      window.clearTimeout(timer);
      request.current = null;
      setBusy(false);
    }
  }

  const form = useRef<HTMLFormElement>(null);
  function submit(event: FormEvent) { event.preventDefault(); void search(); }
  const docs = filterHpWebDocuments(selected?.documents ?? [], filter, category);
  return <section aria-labelledby={id + "-title"} className="premium-glass-card mb-6 space-y-3 rounded-2xl border border-white/10 p-4 text-slate-100 print:hidden">
    <h2 id={id + "-title"} className="font-bold">HP-Web · Documentation technique</h2>
    <p className="text-sm text-slate-300">Trouvez des schémas, procédures et valeurs de contrôle par modèle, année et moteur, sans VIN obligatoire.</p>
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-red-600/40 bg-slate-950 p-3">
      <a href={selected?.catalogUrl || nativeUrl || officialCars} target="_blank" rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold !text-white">Ouvrir le catalogue HP-Web</a>
      <p className="text-sm text-slate-300">Sur téléphone, le catalogue et les schémas s’ouvrent dans un autre onglet. Le Garage reste ouvert. Un accès HP-Web est requis.</p>
    </div>
    <form ref={form} onSubmit={submit} className="grid gap-2 sm:grid-cols-2">
      {fields.map(([key, title, length, example]) => <label key={key} className="grid gap-1 text-sm">{title}
        <input value={input[key]} maxLength={length} required={key !== "engine"} disabled={busy}
          inputMode={key === "year" ? "numeric" : "text"} pattern={key === "year" ? "(19[5-9][0-9]|20[0-9]{2})" : undefined}
          placeholder={example} onChange={e => { setInput({ ...input, [key]: e.target.value }); clear(); }}
          className="w-full rounded-xl border border-slate-600 bg-slate-900 px-3 py-2" />
      </label>)}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button disabled={busy} className="rounded-xl bg-red-700 px-4 py-2 font-semibold disabled:opacity-60">{busy ? "Recherche…" : "Rechercher dans HP-Web"}</button>
        {prefill && <button type="button" disabled={busy} className="text-sm underline" onClick={() => {
          setInput({ make: prefill.make, model: prefill.model, year: String(prefill.year ?? ""), engine: prefill.engine || [prefill.displacement, prefill.fuel].filter(Boolean).join(" ") });
          clear();
        }}>Reprendre les infos du VIN</button>}
      </div>
    </form>
    <section aria-label="Questions rapides" className="space-y-3 rounded-xl border border-slate-700 bg-slate-950 p-3">
      <h3 className="font-semibold">Questions rapides</h3>
      <p className="text-sm text-slate-300">Choisissez ce que vous voulez trouver. Les liens affichés dépendent du véhicule sélectionné.</p>
      <div className="flex flex-wrap gap-2">
        {hpWebQuestions.map(item => <button type="button" key={item.category} aria-pressed={shortcut?.category === item.category}
          className="rounded-lg border border-slate-600 px-3 py-2 text-left text-sm aria-pressed:border-red-400 aria-pressed:bg-red-900/40"
          disabled={busy} onClick={() => {
            setShortcut(item); setCategory(item.category); setFilter("");
            if (!rows?.length && form.current?.reportValidity()) void search(item);
          }}>{item.question}</button>)}
      </div>
      {shortcut && <p role="status" className="text-sm text-slate-200">
        Chemin dans HP-Web : {shortcut.path}. {!selected && "Sélectionnez d’abord le véhicule dans la recherche ou dans le catalogue HP-Web."}
      </p>}
    </section>
    <HpWebBrowserCatalog key={JSON.stringify(input)} fields={input} question={shortcut} />
    <div aria-live="polite">
      {error && <p className="text-sm text-red-300">{error}</p>}
      {rows?.length === 0 && <p className="text-sm">Aucune variante renvoyée. Vérifiez les critères ou retirez le filtre moteur.</p>}
    </div>
    {!!rows?.length && <label className="grid gap-1 text-sm">Confirmer la variante dans le catalogue
      <select value={active ?? ""} onChange={e => { setActive(e.target.value === "" ? undefined : Number(e.target.value)); setFilter(""); setCategory(shortcut?.category || ""); }}
        className="w-full rounded-xl border border-slate-600 bg-slate-900 px-3 py-2">
        <option value="">Choisissez la version correspondant au véhicule</option>
        {rows.map((v, i) => <option key={i} value={i}>{label(v)}</option>)}
      </select>
    </label>}
    {selected && <div className="space-y-3 rounded-xl border border-white/10 p-3">
      <h3 className="font-semibold">{label(selected)}</h3>
      <p className="text-sm">Rubriques à rechercher : {hpDocumentCategories.join(" · ")}</p>
      {selected.documents?.length ? <>
        <label className="grid gap-1 text-sm">Rubrique
          <select value={category} onChange={e => { setCategory(e.target.value); setShortcut(hpWebQuestions.find(q => q.category === e.target.value)); }} className="rounded-xl border border-slate-600 bg-slate-900 px-3 py-2">
            <option value="">Toutes les rubriques</option>
            {hpDocumentCategories.map(c => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">Rechercher parmi les documents signalés
          <input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Ex. schéma électrique" maxLength={80}
            className="rounded-xl border border-slate-600 bg-slate-900 px-3 py-2" />
        </label>
        {docs.length ? <ul className="space-y-2 text-sm">{docs.map(d =>
          <li key={d.url}><a href={d.url} target="_blank" rel="noopener noreferrer" className="text-red-300 underline">{d.title}</a>
          <span className="text-slate-300"> · {d.category}</span></li>)}</ul> :
          <p className="text-sm text-slate-300">Aucun document signalé ne correspond au filtre.</p>}
      </> : <p className="text-sm text-slate-300">La passerelle n’a fourni aucun lien de document pour cette variante. Consultez la rubrique dans HP-Web avec votre accès.</p>}
      {selected.catalogUrl && <a href={selected.catalogUrl} target="_blank" rel="noopener noreferrer" className="inline-block text-sm text-red-300 underline">Ouvrir le catalogue du véhicule dans HP-Web</a>}
    </div>}
    <HpWebViewer key={selected?.catalogUrl || label(selected ?? {make:"",model:""})} catalogUrl={selected?.catalogUrl || nativeUrl} />
    <details className="rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm">
      <summary className="cursor-pointer font-semibold">Tester un vrai schéma HP-Web</summary>
      <p className="my-2">{verifiedHpWebDemo.vehicle} · {verifiedHpWebDemo.title}. Exemple de test, pas une identification de votre véhicule. Votre accès HP-Web est requis.</p>
      <a href={verifiedHpWebDemo.url} target="_blank" rel="noopener noreferrer" className="text-red-200 underline">Ouvrir le schéma d’exemple dans HP-Web</a>
    </details>
  </section>;
}
