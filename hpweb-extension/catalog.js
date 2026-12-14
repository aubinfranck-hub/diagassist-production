// Read and activate only visible controls from the licensed vehicle catalogue.
// No network requests, credential fields, arbitrary selectors or protected document content.
(() => {
  const routes = new Set(["makesOverview","modelOverview","modelTypes","modelDetail","electronicSystems","electronicComfort","repairManuals","repairTimes","adjustmentData"]);
  const stage = () => location.pathname.split("/").pop() || "";
  const visible = e => !!e?.getClientRects().length && getComputedStyle(e).visibility !== "hidden" && !e.closest("[aria-hidden=true], [hidden], .disabled-button, [aria-disabled=true]");
  const display = e => (e.innerText || e.textContent || "").replace(/\s+/g," ").trim().slice(0,165);
  const norm = s => s.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  const sourceRoute = e => {
    try {
      const u = new URL(e.getAttribute("data-url") || e.getAttribute("href"),location.href);
      return u.origin === location.origin && u.pathname.startsWith("/touch/site/layout/") ? u.pathname.split("/").pop() : "";
    } catch { return ""; }
  };
  const section = /^(overview|apercu|maintenance|entretien|repair data|donnees de reparation|electronics|electronique|smartpack\w*\s*\d*)$/;
  const skip = /^(reset|reinitialiser|print|imprimer|estimation|estimate|search|rechercher|select vehicle variant|selectionner une variante du vehicule|voitures|cars|camions|trucks|motos|motorcycles|sign out|deconnexion|log out)/;
  function view() {
    const path=stage();
    if (document.querySelector("input[type=password]")) return {stage:"login",choices:[]};
    if (!routes.has(path)) return {stage:"other",choices:[]};
    const options=[];
    function add(e,kind,text=display(e),detail="") {
      if (!visible(e) || !text || skip.test(norm(text))) return;
      options.push({e,kind,text,detail});
    }
    if (path === "makesOverview" || path === "modelOverview") {
      const destination=path === "makesOverview" ? "modelOverview":"modelTypes";
      for (const e of document.querySelectorAll("#content a[href], #makes a[href], main a[href]"))
        if(sourceRoute(e)===destination) add(e,path === "makesOverview" ? "make":"model",e.querySelector("h3") ? display(e.querySelector("h3")) : display(e),display(e));
    } else if (path === "modelTypes") {
      for (const e of document.querySelectorAll('aside a[href="#"], #content aside a[href="#"], [role="complementary"] a[href="#"]'))
        if(e.querySelector("h3")) add(e,"generation",display(e.querySelector("h3")),display(e.querySelector("p") || e));
      for (const e of document.querySelectorAll("tr[data-typeid][data-url]"))
        if(sourceRoute(e)==="modelDetail") add(e,"motor",Array.from(e.cells).slice(0,2).map(display).join(" · "),Array.from(e.cells).slice(2).map(display).join(" · "));
    } else if (path === "modelDetail" || path === "electronicSystems" || path === "electronicComfort") {
      for (const e of document.querySelectorAll('a[href], .dropdown-items li[data-filter] label')) {
        const text=display(e);
        if (!text || skip.test(norm(text))) continue;
        if(e.matches("label") && path==="modelDetail") { add(e,"equipment"); continue; }
        if (section.test(norm(text))) { add(e,"section"); continue; }
        if (e.matches(".continue-electronic-systems")) {
          const equipmentVisible=[...document.querySelectorAll(".dropdown-items li[data-filter] label")].some(visible);
          if (!equipmentVisible || e.matches(".electronic-btn-bottom")) add(e,"continue");
          continue;
        }
        const route=sourceRoute(e);
        if (["electronicSystems","electronicComfort","repairManuals","repairTimes","adjustmentData"].includes(route) &&
            e.getAttribute("href")!=="#" && route!==path) { add(e,"document"); continue; }
        if (e.closest("#content,main") && (
          (path === "modelDetail" && /^#/.test(e.getAttribute("href")||"") &&
            e.matches(".arrow") &&
            !/^(zoom|monochrome|settings|parametres|retour|back)/.test(norm(text))) ||
          (path.startsWith("electronic") && (e.matches(".components, .canbus, .fault-code-diagnoses, .locations, [data-component]") ||
            /^(composants|components|apercu du can bus|can bus overview|diagnostic des codes defaut|fault code diagnosis|emplacements|locations)$/.test(norm(text))))
        )) add(e,"system");
      }
    }
    const seen=new Set();
    const unique=options.filter(({kind,text,detail})=>{
      if (kind==="continue" && seen.has("continue")) return false;
      if(kind==="continue") seen.add("continue");
      return true;
    }).slice(0,250);
    const heading=[...document.querySelectorAll("#content h1,#content h2,main h1,main h2")].filter(visible).map(display).find(Boolean)||"";
    return {stage:path,heading,choices:unique.map(({e,kind,text,detail},i)=>({
      key:String(i),kind,text,detail,selected:kind==="equipment" && !!(e.control?.checked || e.parentElement?.querySelector("input:checked")),
      e,
    }))};
  }
  chrome.runtime.onMessage.addListener((msg,_sender,send) => {
    if(msg?.target!=="hpweb-catalog") return;
    const result=view();
    const publicResult=()=>({stage:result.stage,heading:result.heading,choices:result.choices.map(({e,...v})=>v)});
    if(msg.action==="read") return send({ok:true,view:publicResult()});
    if(msg.action!=="choose" || msg.stage!==result.stage) return send({ok:false,code:"changed"});
    const item=result.choices.find(e=>e.key===msg.key && e.text===msg.text && e.kind===msg.kind && e.detail===msg.detail);
    if(!item || (item.kind==="continue" && result.choices.some(x=>x.kind==="equipment") && !result.choices.some(x=>x.kind==="equipment" && x.selected)))
      return send({ok:false,code:"confirm-equipment"});
    send({ok:true}); item.e.click();
  });
})();
