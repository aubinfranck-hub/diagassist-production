import { useEffect, useRef, useState } from 'react';

export type GuideRequest = { image: string; mimeType: 'image/jpeg'; question: string; consent: true };
export type TabletAssistProps = { askGuide: (request: GuideRequest) => Promise<string>; domain: 'auto' | 'it' };
const button = 'rounded-xl border border-slate-600 px-4 py-2.5 text-sm font-bold text-[#f8fafc] disabled:opacity-40 hover:bg-[#1e293b]';
const primary = 'rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-[#f8fafc] disabled:opacity-40 hover:bg-red-700';

export function TabletAssistPanel({ askGuide, domain }: TabletAssistProps) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const mounted = useRef(false);
  const [peer, setPeer] = useState('');
  const [authorized, setAuthorized] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [starting, setStarting] = useState(false);
  const [mode, setMode] = useState<'manual'|'guide'>('manual');
  const [frame, setFrame] = useState('');
  const [question, setQuestion] = useState('');
  const [consent, setConsent] = useState(false);
  const [reply, setReply] = useState('');
  const [decision, setDecision] = useState<'approved'|'rejected'|null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function clearGuide() {
    generation.current++;
    setFrame(''); setConsent(false); setReply(''); setDecision(null); setBusy(false);
  }
  function stop() {
    generation.current++;
    stream.current?.getTracks().forEach(t => t.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    setSharing(false); setStarting(false);
    clearGuide();
  }
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current++;
      stream.current?.getTracks().forEach(t => t.stop());
      stream.current = null;
    };
  }, []);
  async function start() {
    if (!authorized || starting || stream.current) return;
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setError('Aperçu de fenêtre non disponible dans ce navigateur. Utilisez Chrome ou Edge sur votre PC.'); return;
    }
    setError(''); setStarting(true);
    const run = ++generation.current;
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      if (!mounted.current || generation.current !== run) { s.getTracks().forEach(t => t.stop()); return; }
      const track = s.getVideoTracks()[0];
      // The sharing prompt is the controller's explicit choice. Never accept a whole monitor.
      if (!track || track.getSettings().displaySurface !== 'window') {
        s.getTracks().forEach(t => t.stop());
        setError('Sélectionnez uniquement la fenêtre RustDesk, pas le bureau entier ni un onglet.'); return;
      }
      stream.current = s;
      track.addEventListener('ended', () => { if(mounted.current && stream.current === s) stop(); }, { once: true });
      if (video.current) { video.current.srcObject = s; await video.current.play().catch(() => undefined); }
      if (mounted.current && generation.current === run && stream.current === s) setSharing(true);
    } catch { if (mounted.current && generation.current === run) setError('Partage annulé ou non autorisé.'); }
    finally { if (mounted.current && generation.current === run) setStarting(false); }
  }
  function capture() {
    const v = video.current;
    if (!sharing || !v?.videoWidth || !stream.current?.getVideoTracks().some(t => t.readyState === 'live')) return;
    clearGuide(); setError('');
    const scale = Math.min(1, 1000 / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(v.videoWidth * scale));
    c.height = Math.max(1, Math.round(v.videoHeight * scale));
    const ctx = c.getContext('2d');
    if (!ctx) { setError('Capture impossible.'); return; }
    ctx.drawImage(v, 0, 0, c.width, c.height);
    for (const quality of [0.72, 0.52, 0.32]) {
      const data = c.toDataURL('image/jpeg', quality);
      if (data.length <= 400_000) { setFrame(data); return; }
    }
    setError('Capture trop volumineuse. Réduisez la fenêtre distante.');
  }
  async function analyze() {
    if (!sharing || !frame || !consent || busy || reply) return;
    const run = ++generation.current;
    const payload: GuideRequest = { image: frame.split(',')[1]!, mimeType:'image/jpeg', question:question.trim(), consent:true };
    setBusy(true); setError(''); setConsent(false); setDecision(null);
    try {
      const answer = await askGuide(payload);
      if (mounted.current && run === generation.current) setReply(answer);
    } catch {
      if (mounted.current && run === generation.current) setError('Analyse indisponible. Aucun contrôle automatique effectué. Réessayez seulement si nécessaire.');
    } finally { if (mounted.current && run === generation.current) setBusy(false); }
  }
  const validPeer = /^[A-Za-z0-9_-]{3,32}$/.test(peer.trim());
  const launch = authorized && validPeer ? `rustdesk://connection/new/${encodeURIComponent(peer.trim())}` : undefined;
  return <section className="space-y-4 rounded-2xl border border-slate-700 bg-[#0f172a] p-5 text-[#f8fafc]">
    <div><p className="text-xs font-bold uppercase tracking-widest text-[#f87171]">Pilote tablette · accès administrateur</p>
      <h2 className="mt-2 text-2xl font-black">Contrôle et guidage IA</h2>
      <p className="mt-2 text-sm text-[#cbd5e1]">La fenêtre RustDesk s'affiche dans la console. La manipulation est réalisée manuellement dans RustDesk ; l'IA ne clique jamais.</p></div>
    <p className="rounded-xl border border-amber-500/40 bg-[#422006] p-3 text-sm text-[#fef3c7]">{domain === 'auto' ? 'Essai sur votre tablette, véhicule déconnecté. Aucun codage, effacement de codes ni commande d’actionneur.' : 'Essai uniquement sur votre propre appareil ou un appareil dont le propriétaire a explicitement autorisé la session.'} Le propriétaire doit ouvrir RustDesk et accepter l'écran et le contrôle.</p>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={authorized} onChange={e=>{setAuthorized(e.target.checked);if(!e.target.checked)stop();}}/> J'ai l'accord du propriétaire pour cette session de test.</label>
    <div className="flex flex-wrap gap-2">
      <input aria-label="Identifiant RustDesk" className="min-w-[180px] flex-1 rounded-xl border border-slate-600 bg-[#172033] px-3 py-2 text-[#f8fafc]" value={peer} maxLength={32} onChange={e=>setPeer(e.target.value)} placeholder="Identifiant RustDesk de la tablette"/>
      {launch ? <a className={primary} href={launch}>Ouvrir RustDesk</a> : <button className={button} disabled>Ouvrir RustDesk</button>}
    </div>
    <p className="text-xs text-[#94a3b8]">L’identifiant n'est pas conservé. Saisissez tout mot de passe uniquement dans RustDesk. Si le propriétaire refuse, arrêtez la session.</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={mode==='manual'?primary:button} disabled={starting} onClick={()=>{setMode('manual');clearGuide();}}>Mode manuel</button>
      <button type="button" className={mode==='guide'?primary:button} disabled={starting} onClick={()=>setMode('guide')}>Mode IA guidée</button>
      {!sharing && <button className={button} disabled={!authorized || starting} onClick={()=>void start()}>Afficher la fenêtre RustDesk</button>}
      {(sharing || starting) && <button className={button} onClick={stop}>Arrêter l’aperçu</button>}
    </div>
    <video ref={video} muted playsInline autoPlay className={sharing?'w-full rounded-xl bg-black max-h-[480px] object-contain':'hidden'} />
    {!sharing && <div className="rounded-xl border border-dashed border-slate-600 p-7 text-center text-sm text-[#94a3b8]">Aucun écran partagé. Aucune donnée envoyée.</div>}
    {mode==='manual' && sharing && <p className="text-sm text-[#cbd5e1]">Aperçu local, sans transmission. Reprenez la fenêtre RustDesk pour cliquer et saisir du texte. Arrêtez aussi la session dans RustDesk quand vous avez fini.</p>}
    {mode==='guide' && <div className="space-y-3 rounded-xl border border-slate-700 p-4">
      <h3 className="font-bold">Qwen · assistance textuelle</h3>
      <button className={button} disabled={!sharing} onClick={capture}>Capturer cet écran</button>
      {frame && <><img src={frame} alt="Capture à vérifier avant transmission" className="max-h-80 rounded-lg object-contain"/>
        <label className="block text-sm">Question (facultative)<input className="mt-1 w-full rounded-lg border border-slate-600 bg-[#172033] p-2" maxLength={300} value={question} onChange={e=>setQuestion(e.target.value)}/></label>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={consent} disabled={busy||!!reply} onChange={e=>setConsent(e.target.checked)}/> J’autorise cette capture à être transmise à Qwen (Alibaba Cloud) et ne contient pas de mot de passe, donnée privée ou écran de paiement.</label>
        <button className={primary} disabled={!consent||busy||!!reply} onClick={()=>void analyze()}>{busy?'Analyse…':'Analyser cette capture (1 appel Qwen)'}</button>
      </>}
      {reply && <div className="space-y-2 rounded-lg bg-[#1e293b] p-3">
        <p className="text-xs font-bold text-[#fca5a5]">Suggestion, pas une commande</p>
        <p className="text-sm whitespace-pre-wrap">{reply}</p>
        {!decision && <div className="flex flex-wrap gap-2"><button className={button} onClick={()=>setDecision('approved')}>Valider pour exécution manuelle</button><button className={button} onClick={()=>setDecision('rejected')}>Rejeter</button></div>}
        {decision && <p role="status" className="text-sm text-[#e2e8f0]">{decision==='approved'?'Validée : exécutez vous-même uniquement si l’écran et la situation correspondent. Aucun clic automatique.':'Rejetée. Aucune action exécutée.'}</p>}
      </div>}
    </div>}
    {error && <p role="alert" className="rounded-lg bg-[#450a0a] p-3 text-sm text-[#fecaca]">{error}</p>}
  </section>;
}
