import { useEffect, useRef, useState } from "react";
import { filterHpWebDocuments, licensedHpWebLinks } from "../modules/vehicle/hpwebDocuments";

type Link = { title: string; url: string };
const home = "https://fr.hp-web.in/";
export default function HpWebViewer({catalogUrl}: {catalogUrl?: string}) {
  const [query, setQuery] = useState("");
  const [docs, setDocs] = useState<Link[]>([]);
  const [status, setStatus] = useState("");
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef<string | undefined>(undefined);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.source !== window || event.origin !== window.location.origin || event.data?.source !== "diagassist-ext") return;
      if (event.data.kind === "hpweb-ready") { setConnected(true); return; }
      if (event.data.kind !== "hpweb-res" || !pending.current || event.data.id !== pending.current) return;
      pending.current = undefined;
      window.clearTimeout(timer.current);
      setBusy(false);
      if (event.data.ok !== true) {
        setStatus(event.data.code === "multiple-hpweb-tabs"
          ? "Plusieurs onglets HP-Web sont ouverts. Gardez seulement celui de ce véhicule, puis actualisez."
          : "Ouvrez HP-Web, sélectionnez la variante, puis actualisez ici.");
        return;
      }
      if (event.data.view?.loginRequired) { setStatus("Connectez-vous dans HP-Web avec votre accès, puis actualisez ici."); return; }
      const found = licensedHpWebLinks(event.data.view?.documents);
      setDocs(found);
      setStatus(found.length ? "Liens repérés dans votre onglet HP-Web. Vérifiez que c’est la bonne variante." : "Pas de lien direct dans cette page. Le schéma peut se trouver dans une rubrique ou dans la visionneuse HP-Web.");
    }
    window.addEventListener("message",onMessage);
    window.postMessage({source:"diagassist",kind:"hpweb-ping"},window.location.origin);
    return () => {
      window.removeEventListener("message",onMessage);
      window.clearTimeout(timer.current);
      pending.current=undefined;
    };
  }, []);

  function refresh() {
    if (pending.current) return;
    const id = crypto.randomUUID();
    pending.current = id;
    setDocs([]);
    setBusy(true);
    setStatus("Lecture des liens visibles dans votre onglet HP-Web…");
    timer.current = window.setTimeout(() => {
      pending.current = undefined;
      setBusy(false);
      setStatus("L’extension ne répond pas. Vous pouvez toujours consulter HP-Web dans l’autre fenêtre.");
    }, 4500);
    window.postMessage({source:"diagassist",kind:"hpweb-cmd",action:"licensed-view",id},window.location.origin);
  }

  function openSite() {
    const width = Math.max(380, Math.floor(screen.availWidth / 2));
    window.open(catalogUrl || home, "_blank", "popup,noopener,noreferrer,width="+width+",height="+screen.availHeight+",left="+Math.floor(screen.availWidth/2)+",top=0");
  }
  const visible = filterHpWebDocuments(docs, query);
  return <section aria-label="Consulter avec votre accès HP-Web" className="space-y-4 rounded-2xl border border-slate-700 bg-slate-950 p-4 text-slate-100">
      <h3 className="text-lg font-bold">Consulter avec votre accès HP-Web</h3>
      <p className="text-sm text-slate-300">Gardez DiagAssist ouvert et consultez les schémas et procédures dans la fenêtre HP-Web, avec votre propre accès.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={openSite} className="rounded-xl bg-red-700 px-4 py-2 font-semibold">Ouvrir la fenêtre à côté</button>
        <a href={catalogUrl || home} target="_blank" rel="noopener noreferrer" className="p-2 text-sm text-red-200 underline">Ouvrir dans un onglet</a>
      </div>
      <div className="space-y-3 rounded-xl border border-slate-700 p-3">
        <h3 className="font-semibold">Documents dans l’onglet HP-Web</h3>
        <p className="text-sm text-slate-300">{connected ? "Extension détectée. Ouvrez d’abord la rubrique du bon véhicule dans HP-Web." : "Sur ordinateur, l’extension DiagAssist × HP-Web permet de lister les liens de votre onglet. Sur mobile, utilisez l’onglet HP-Web directement."}</p>
        {connected && <button type="button" disabled={busy} onClick={refresh} className="rounded-lg border border-slate-600 px-3 py-2 text-sm disabled:opacity-60">Actualiser les liens</button>}
        <p aria-live="polite" className="text-sm text-slate-300">{status}</p>
        {docs.length > 0 && <label className="grid gap-1 text-sm">Filtrer les liens de la fenêtre HP-Web
          <input className="rounded-lg border border-slate-600 bg-slate-900 p-2" value={query} maxLength={80} onChange={e => setQuery(e.target.value)} />
        </label>}
        {docs.length > 0 && !visible.length && <p className="text-sm">Aucun lien ne correspond au filtre.</p>}
        <ul className="space-y-2 text-sm">{visible.map(d=><li key={d.url}><a className="text-red-200 underline" href={d.url} target="_blank" rel="noopener noreferrer">{d.title}</a></li>)}</ul>
      </div>
  </section>;
}
