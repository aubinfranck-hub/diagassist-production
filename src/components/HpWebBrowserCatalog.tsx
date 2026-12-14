import { useEffect, useRef, useState } from "react";

import { hpWebQuestionChoice } from "../modules/vehicle/hpwebQuestionChoice";
import type { hpWebQuestions } from "../modules/vehicle/hpwebCategories";

type Question = (typeof hpWebQuestions)[number];
type Fields = { make: string; model: string; year: string; engine: string };
type Choice = { key: string; kind: string; text: string; detail: string; selected?: boolean };
type View = { stage: string; heading?: string; choices: Choice[] };
type Reply = { ok: boolean; code?: string; view?: View };
const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const steps: Record<string,string> = {
  makesOverview: "Marque", modelOverview: "Modèle", modelTypes: "Génération et moteur",
  modelDetail: "Rubriques, systèmes et équipements", electronicSystems: "Systèmes et composants",
  electronicComfort: "Schéma de câblage", repairManuals: "Procédure de réparation",
  repairTimes: "Temps de réparation", adjustmentData: "Données de réglage",
};
function years(text:string, requested:string) {
  if (!/^(19|20)\d\d$/.test(requested)) return true;
  const candidates = text.match(/(?:19|20)\d{2}/g)?.map(Number) || [];
  if (!candidates.length) return true;
  const low=candidates[0], high=candidates[1] ?? (/\.\.\.|[-–]\s*$/.test(text) ? Infinity : low);
  return Number(requested)>=low && Number(requested)<=high;
}
function selectOptions(choices:Choice[],fields:Fields,filter:string) {
  const words=norm(filter).split(" ").filter(Boolean);
  const haveEquipment=choices.some(c=>c.kind==="equipment");
  return choices.filter(c => {
    if(haveEquipment && c.kind==="continue") return true;
    if((c.kind==="generation" || c.kind==="motor") && !years(c.detail,fields.year)) return false;
    if(!words.length) return true;
    const all = norm(c.text+" "+c.detail);
    return words.every(word=>all.includes(word));
  });
}

export function HpWebBrowserCatalog({ fields, question }: { fields: Fields; question?: Question }) {
  const [available,setAvailable]=useState(false);
  const [view,setView]=useState<View>();
  const [filter,setFilter]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const pending=useRef<{id:string;finish:(r:Reply)=>void;timer:number}|undefined>(undefined);
  useEffect(()=>{
    function receive(e:MessageEvent) {
      if(e.source!==window || e.origin!==location.origin || e.data?.source!=="diagassist-ext") return;
      if(e.data.kind==="hpweb-ready" && e.data.catalog===true) {setAvailable(true);return;}
      const job=pending.current;
      if(!job || e.data.kind!=="hpweb-res" || job.id!==e.data.id) return;
      pending.current=undefined;
      window.clearTimeout(job.timer);
      job.finish(e.data);
    }
    window.addEventListener("message",receive);
    window.postMessage({source:"diagassist",kind:"hpweb-ping"},location.origin);
    return ()=>{window.removeEventListener("message",receive);const job=pending.current; pending.current=undefined;if(job){window.clearTimeout(job.timer);job.finish({ok:false,code:"closed"});}};
  },[]);
  function command(action:string,args?:unknown):Promise<Reply> {
    if(pending.current) return Promise.resolve({ok:false,code:"busy"});
    return new Promise(finish=>{
      const id=crypto.randomUUID();
      const timer=window.setTimeout(()=>{pending.current=undefined;finish({ok:false,code:"timeout"});},10500);
      pending.current={id,finish,timer};
      window.postMessage({source:"diagassist",kind:"hpweb-cmd",id,action,args},location.origin);
    });
  }
  function ask(choice:Choice, stage:string) {return command("catalog-choose",{...choice,stage});}
  async function run(action:string, choice?:Choice, goal?:Question) {
    if(busy) return;
    setBusy(true);
    setMessage("");
    try {
      let r=choice && view ? await ask(choice,view.stage) : await command(action);
      if(action==="catalog-start" && r.view?.stage==="makesOverview") {
        const make=r.view.choices.filter(c=>c.kind==="make" && norm(c.text)===norm(fields.make));
        if(make.length===1) r=await ask(make[0],r.view.stage);
        if(r.view?.stage==="modelOverview") {
          const model=r.view.choices.filter(c=>c.kind==="model" && [norm(c.text),norm(c.text).replace(/\s+(?:19|20)\d{2}(?:\s+(?:19|20)\d{2})?$/,"")].includes(norm(fields.model)));
          if(model.length===1) r=await ask(model[0],r.view.stage);
        }
      }
      let matchedGoal = false;
      if (goal && r.ok && r.view && ["modelDetail","electronicSystems","electronicComfort"].includes(r.view.stage)) {
        const target = hpWebQuestionChoice(goal.category, r.view.choices);
        if (target) {
          r = await ask(target, r.view.stage);
          matchedGoal = !!r.ok;
        }
      }
      if(r.view && Array.isArray(r.view.choices)) {
        setView(r.view);
        setFilter("");
        if (choice?.kind==="document" && ["electronicComfort","repairManuals","repairTimes","adjustmentData"].includes(r.view.stage)) {
          const opened = await command("catalog-open");
          setMessage(opened.ok ? "Document ouvert dans votre onglet HP-Web." : "Ouvrez le document dans votre onglet HP-Web.");
        } else if (matchedGoal) {
          setMessage("Rubrique trouvée dans HP-Web. Choisissez le document ou ouvrez la rubrique dans l’onglet.");
        } else if (goal && !["makesOverview","modelOverview","modelTypes","login"].includes(r.view.stage)) {
          setMessage("Aucune rubrique correspondante n’a été reconnue sur cette page. Vérifiez les choix HP-Web affichés.");
        }
      } else if(!r.ok && r.code!=="closed") {
        setMessage(r.code==="confirm-equipment" ? "Choisissez d’abord l’équipement exact dans la liste."
          : "La page a changé ou charge encore. Actualisez le catalogue ou ouvrez l’onglet HP-Web.");
        if(r.code==="changed") setView(undefined);
      }
    } finally {setBusy(false);}
  }
  const options=view ? selectOptions(view.choices,fields,filter) : [];
  const engine=norm(fields.engine);
  const prioritised=engine ? [...options].sort((a,b)=>Number(b.kind==="motor"&&norm(b.text).includes(engine))-Number(a.kind==="motor"&&norm(a.text).includes(engine))) : options;
  if(!available) return null;
  return <section aria-label="Catalogue HP-Web connecté" className="space-y-3 rounded-xl border border-red-400/40 bg-slate-950 p-3">
    <h3 className="font-semibold">Catalogue HP-Web connecté</h3>
    <p className="text-sm text-slate-300">Interrogez le catalogue officiel sans VIN et sans IA. Choisissez la génération, le moteur et l’équipement exacts ; le schéma reste dans votre onglet HP-Web.</p>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" disabled={busy} onClick={()=>void run("catalog-start",undefined,question)} className="rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">{view ? "Recommencer la recherche" : "Rechercher avec ma session HP-Web"}</button>
      {view && <>
        {question && ["modelDetail","electronicSystems","electronicComfort"].includes(view.stage) &&
          <button type="button" disabled={busy} onClick={()=>void run("catalog-read",undefined,question)}
            className="rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">Chercher la rubrique : {question.category}</button>}
        <button type="button" disabled={busy} onClick={()=>void run("catalog-read")} className="rounded-lg border border-slate-600 px-3 py-2 text-sm">Actualiser</button>
        <button type="button" disabled={busy} onClick={()=>void run("catalog-open")} className="rounded-lg border border-slate-600 px-3 py-2 text-sm">Voir dans HP-Web</button>
      </>}
    </div>
    <p aria-live="polite" className="text-sm">{busy ? "Lecture du catalogue…" : message}</p>
    {view?.stage==="login" && <p className="text-sm">Ouvrez l’onglet HP-Web, connectez-vous avec votre accès, puis relancez la recherche.</p>}
    {view && steps[view.stage] && <div className="space-y-2">
      <h4 className="font-semibold">{steps[view.stage]}{view.heading && " · "+view.heading}</h4>
      {!!view.choices.length && <>
        <label className="grid gap-1 text-sm">Filtrer les choix affichés
          <input aria-label="Filtrer les choix HP-Web" value={filter} onChange={e=>setFilter(e.target.value)} maxLength={80} className="rounded-lg border border-slate-600 bg-slate-900 p-2" />
        </label>
        <ul className="max-h-96 space-y-1 overflow-y-auto">
          {prioritised.map(c=><li key={c.key}><button type="button" disabled={busy} onClick={()=>void run("catalog-choose",c,c.kind==="motor" ? question : undefined)} className="w-full rounded-lg border border-slate-700 p-2 text-left text-sm disabled:opacity-60">
            {c.selected && "✓ "}{c.text}{c.detail && c.detail!==c.text && <span className="block text-xs text-slate-300">{c.detail}</span>}
          </button></li>)}
        </ul>
        {!options.length && <p className="text-sm">Aucun choix visible pour ce filtre. Essayez un autre mot ou vérifiez l’année.</p>}
      </>}
      {!view.choices.length && <p className="text-sm">Cette page ne propose pas de choix dans le Garage. Ouvrez-la dans HP-Web pour la consulter.</p>}
    </div>}
    {view?.stage==="other" && <p className="text-sm">Cette page se consulte dans la fenêtre HP-Web.</p>}
  </section>;
}
