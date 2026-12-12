import { useEffect, useRef, useState } from "react";

type Link = { title: string; url: string };
const home = "https://fr.hp-web.in/";
export default function HpWebViewer({catalogUrl}: {catalogUrl?: string}) {
  const dialog = useRef<HTMLDialogElement>(null);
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
      if (event.data.ok !== true) { setStatus("Ouvrez HP-Web, sélectionnez la variante, puis actualisez ici."); return; }
      if (event.data.view?.loginRequired) { setStatus("Connectez-vous dans HP-Web avec votre accès, puis actualisez ici."); return; }
      const found: Link[] = [];
      for (const item of Array.isArray(event.data.view?.documents) ? event.data.view.documents.slice(0,25) : []) {
        try {
          const url = new URL(item?.url);
          if (typeof item?.title !== "string" || item.title.length > 100 || url.origin !== new URL(home).origin ||
              url.username || url.password || url.hash || url.href.length > 400) continue;
          if (!/^\/touch\/site\/layout\/[A-Za-z][A-Za-z0-9_-]*$/.test(url.pathname)) continue;
          const allowed = new Set(["makeId","modelGroupId","modelTypeId","documentId","sectionId","categoryId","systemId"]);
          const pairs = [...url.searchParams];
          if (pairs.some(([k,v]) => !allowed.has(k) || !/^[A-Za-z0-9_-]{1,64}$/.test(v)) ||
              new Set(pairs.map(([k])=>k)).size !== pairs.length) continue;
          found.push({url:url.href,title:item.title});
        } catch { /* Ignore untrusted links. */ }
      }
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
  return <>
    <button type="button" onClick={()=>dialog.current?.showModal()} className="rounded-xl border border-red-400/50 px-4 py-2 text-sm font-semibold text-red-200">
      Ouvrir l’espace schémas HP-Web
    </button>
    <dialog ref={dialog} aria-label="Espace schémas HP-Web" className="m-auto w-[min(94vw,42rem)] max-h-[85dvh] space-y-4 overflow-y-auto rounded-2xl border border-slate-600 bg-slate-950 p-5 text-slate-100 backdrop:bg-black/70">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-xl font-bold">Espace schémas HP-Web</h2>
        <form method="dialog"><button value="close" className="rounded-lg border border-slate-600 px-3 py-1">Fermer</button></form>
      </div>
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
        <ul className="space-y-2 text-sm">{docs.map(d=><li key={d.url}><a className="text-red-200 underline" href={d.url} target="_blank" rel="noopener noreferrer">{d.title}</a></li>)}</ul>
      </div>
    </dialog>
  </>;
}
