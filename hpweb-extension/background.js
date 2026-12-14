// Garde un onglet HP-Web de l'utilisateur et exécute les commandes de l'agent dedans.
const HP_WEB_HOME = "https://fr.hp-web.in/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let hpTabId = null;

async function findTab() {
  if (hpTabId != null) {
    try { const t = await chrome.tabs.get(hpTabId); if (t?.url && new URL(t.url).origin === "https://fr.hp-web.in") return t; } catch {}
    hpTabId = null;
  }
  const [existing] = await chrome.tabs.query({ url: "https://fr.hp-web.in/*" });
  if (existing) { hpTabId = existing.id; return existing; }
  return null;
}

async function ensureTab(focus) {
  let tab = await findTab();
  if (!tab) tab = await chrome.tabs.create({ url: HP_WEB_HOME, active: true });
  else if (focus) await chrome.tabs.update(tab.id, { active: true });
  hpTabId = tab.id;
  await waitComplete(tab.id);
  return tab.id;
}

async function waitComplete(tabId, timeout = 15000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const t = await chrome.tabs.get(tabId).catch(() => null);
    if (t?.status === "complete") return;
    await sleep(250);
  }
}

function sendToContent(tabId, action, args) {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, { target: "hpweb-content", action, args }, (res) => {
      // Une navigation coupe le canal de réponse : ce n'est pas une erreur.
      resolve(chrome.runtime.lastError ? { ok: true, navigated: true } : res);
    });
  });
}

async function snapshotWithRetry(tabId) {
  for (let i = 0; i < 8; i++) {
    await waitComplete(tabId);
    const res = await sendToContent(tabId, "snapshot", {});
    if (res?.ok && res.page) return res.page;
    await sleep(500); // le script de contenu n'est pas encore chargé sur la nouvelle page
  }
  throw new Error("Page HP-Web illisible (Cloudflare ou chargement en cours ?)");
}

async function run(action, args) {
  if (action === "licensed-view") {
    // Do not reuse the voice copilot's remembered tab; the viewer must not pick
    // the wrong vehicle when multiple licensed tabs are open.
    const eligible = (await chrome.tabs.query({ url: "https://fr.hp-web.in/*" }))
      .filter(tab => Number.isInteger(tab.id) && typeof tab.url === "string" &&
        new URL(tab.url).origin === "https://fr.hp-web.in");
    if (eligible.length > 1) return { ok: false, code: "multiple-hpweb-tabs" };
    if (!eligible.length) return { ok: false, code: "no-hpweb-tab" };
    const result = await sendToContent(eligible[0].id, "licensed-view", {});
    if (!result?.view) return { ok: false, error: "La page HP-Web n’est pas encore lisible." };
    return { ok: true, view: result.view };
  }
  const tabId = await ensureTab(action === "open");
  if (action === "open" || action === "snapshot") return { ok: true, page: await snapshotWithRetry(tabId) };
  const res = await sendToContent(tabId, action, args);
  if (res && res.ok === false) return { ok: false, error: res.error };
  await sleep(900);
  return { ok: true, page: await snapshotWithRetry(tabId) };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.target !== "hpweb-background") return;
  const result = /^catalog-(start|read|choose|open)$/.test(msg.action || "")
    ? runCatalog(msg.action,msg.args || {},sender) : run(msg.action, msg.args || {});
  result.then(sendResponse).catch((e) => sendResponse({ ok: false, error: String(e?.message || e) }));
  return true; // réponse asynchrone
});

// One explicitly started catalogue tab per Garage tab, surviving service-worker restarts.
const catalogRoot = "https://fr.hp-web.in/touch/site/layout/makesOverview";
const catalogLocks = new Set();
async function runCatalog(action,args,sender) {
  const origin = new URL(sender.url || "https://invalid.example").origin;
  if (!Number.isInteger(sender.tab?.id) || !["https://diagassist.app","https://www.diagassist.app","https://diagnostic.diagassist.app","https://diagassist-production.onrender.com","http://localhost:3000"].includes(origin))
    return {ok:false,code:"origin"};
  const parent = sender.tab.id;
  if (catalogLocks.has(parent)) return {ok:false,code:"busy"};
  catalogLocks.add(parent);
  try {
    const slot = "hp-catalog-"+parent;
    const state = (await chrome.storage.session.get(slot))[slot];
    let tab = Number.isInteger(state) ? await chrome.tabs.get(state).catch(()=>null) : null;
    if(tab && !tab.url?.startsWith("https://fr.hp-web.in/")) tab=null;
    if(action==="catalog-start") {
      tab = tab ? await chrome.tabs.update(tab.id, {url:catalogRoot}) : await chrome.tabs.create({url:catalogRoot,active:false});
      await chrome.storage.session.set({[slot]:tab.id});
      await waitComplete(tab.id,6000);
    }
    if(!tab?.id) return {ok:false,code:"start"};
    if(action==="catalog-open") { await chrome.tabs.update(tab.id,{active:true}); return {ok:true}; }
    const send=(payload)=>chrome.tabs.sendMessage(tab.id,{target:"hpweb-catalog",...payload}).catch(()=>null);
    if(action==="catalog-choose") {
      const payload={action:"choose",stage:String(args.stage||"").slice(0,32),key:String(args.key||"").slice(0,3),
        text:String(args.text||"").slice(0,165),kind:String(args.kind||"").slice(0,20),detail:String(args.detail||"").slice(0,165)};
      const outcome=await send(payload);
      if(!outcome?.ok) return outcome||{ok:false,code:"changed"};
      await sleep(400); // same-page filters and full navigations both occur
      await waitComplete(tab.id,6000);
    }
    for(let i=0;i<8;i++) {
      const outcome=await send({action:"read"});
      if(outcome?.view) return outcome;
      await sleep(250);
    }
    return {ok:false,code:"unavailable"};
  } finally {catalogLocks.delete(parent);}
}
chrome.tabs.onRemoved?.addListener(id=>{ chrome.storage.session.remove("hp-catalog-"+id).catch(()=>{}); });
