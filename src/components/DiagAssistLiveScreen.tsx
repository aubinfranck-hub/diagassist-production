import { openCredits, creditsChanged, isCreditsExhausted } from "./credits/creditsBus";
import React, { useState, useRef, useEffect } from "react";
import {
  Paperclip,
  Camera,
  X,
  Phone,
  PhoneOff,
  Gauge,
  Radio,
  Sparkles,
  Video as VideoIcon,
  CheckCircle2,
  ChevronRight,
  Send,
  Volume2,
  VolumeX,
  Mic,
  MicOff,
  AlertCircle,
  MessageSquare,
  RefreshCw,
  Wrench,
  Activity,
  Layers,
  HelpCircle,
  FileCheck2,
  Plus
} from "lucide-react";
import { Diagnosis, ChatMessage, DiagnosticLoopState, GeminiLoopTurnResponse, InitialProof, LoopPhase } from "../types";
import { playMicStartSound, playMicStopSound, playNotificationSound } from "../utils/audioEngine";

const LOOP_PHASE_LABELS: Record<LoopPhase, string> = {
  action_avant_dtc: "Élimination rapide (avant lecture des codes)",
  verification_technique: "Vérification technique",
  validation_post_reparation: "Vérification post-réparation",
  conclusion: "Conclusion du diagnostic",
};

const ETAT_VEHICULE_LABELS: Record<"contact_on" | "moteur_tournant" | "moteur_eteint", string> = {
  contact_on: "contact mis, moteur arrêté",
  moteur_tournant: "moteur tournant",
  moteur_eteint: "moteur éteint",
};
import { globalAdManager } from "../services/adManager";
import { attachHpWebBridge } from "../services/hpwebExtensionBridge";


// ---------------------------------------------------------------------------
// TOKENS — identiques à l'écran Chat pour cohérence de marque DiagAssist
// ---------------------------------------------------------------------------
const T = {
  bg: "#12151A",
  panel: "#1B2029",
  panelAlt: "#20262F",
  border: "#2A3038",
  accent: "#FF7A29",
  accentDim: "#7A3D1B",
  confirm: "#3ED598",
  critical: "#FF4757",
  text: "#EDEFF2",
  muted: "#8B93A1",
};

const FONT_IMPORT = `
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500&family=Barlow+Condensed:wght@600;700&display=swap');
`;

let uid = 0;
const nextId = () => `c${++uid}`;

function fileKind(file: File) {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("video/")) return "video";
  return "file";
}

function formatTime(s: number) {
  const m = Math.floor(s / 60).toString().padStart(2, "0");
  const sec = (s % 60).toString().padStart(2, "0");
  return `${m}:${sec}`;
}

// Clean markdown characters for TTS so SpeechSynthesis doesn't read out "astérisque", "hashtag", etc.
function cleanPhoneticText(text: string): string {
  if (!text) return "";
  return text
    .replace(/[\*\#\`\-\_\~]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

interface DiagAssistLiveScreenProps {
  diagnosis: Diagnosis | null;
  chatHistory: ChatMessage[];
  onSendMessage: (text: string, file?: string, mimeType?: string, fileName?: string) => Promise<boolean>;
  isSendingChat: boolean;
  assistantName: string;
  isPremiumActive: boolean;
  isAdminAccount: boolean;
  onUpgradeClick: () => void;
  isLiveActive: boolean;
  setIsLiveActive: (active: boolean) => void;
  onLoadDemo: () => void;
  setActiveTab: (tab: "diagnose" | "live" | "prices" | "admin") => void;
}

interface CaptureItem {
  id: string;
  kind: "image" | "video" | "file";
  url: string;
  status: "envoi" | "ok" | "erreur";
  base64?: string;
  mimeType?: string;
  fileName?: string;
}

// Rapport de défaut complet envoyé à l'IA du Live (avant : seulement véhicule, résumé et codes).
function buildReportContext(d: Diagnosis | null | undefined): string {
  if (!d) return "SITUATION VÉHICULE EN DIRECT:\nAucun rapport de défaut chargé : demande le véhicule et le symptôme.";
  const dtc = d.dtcCodesDetected?.length ? d.dtcCodesDetected.map(c => `${c.code}: ${c.description}`).join(", ") : "Aucun code OBD";
  const lines = [
    "RAPPORT DE DÉFAUT CHARGÉ PAR LE MÉCANICIEN (à utiliser dès le début) :",
    `Modèle: ${d.brandModelInfo || "Véhicule non précisé"}`,
    `Gravité: ${d.severity}${d.severityDescription ? " — " + d.severityDescription : ""}`,
    `Codes DTC: ${dtc}`,
    `Panne principale: ${d.explanationText || "Recherche de panne en cours"}`,
  ];
  if (d.probableCauses?.length) lines.push("Causes probables:\n" + d.probableCauses.map(c => `- ${c}`).join("\n"));
  if (d.immediateRecommendations?.length) lines.push("Recommandations immédiates:\n" + d.immediateRecommendations.map(c => `- ${c}`).join("\n"));
  if (d.repairGuideSteps?.length) lines.push("Étapes de réparation prévues:\n" + d.repairGuideSteps.map(r => `${r.stepNumber}. ${r.title}`).join("\n"));
  return lines.join("\n").slice(0, 3800);
}

export default function DiagAssistLiveScreen({
  diagnosis,
  chatHistory,
  onSendMessage,
  isSendingChat,
  assistantName,
  isPremiumActive,
  isAdminAccount,
  onUpgradeClick,
  isLiveActive,
  setIsLiveActive,
  onLoadDemo,
  setActiveTab,
}: DiagAssistLiveScreenProps) {
  const [callState, setCallState] = useState<"idle" | "connecting" | "live">(
    "idle"
  );
  const [qwenPilot, setQwenPilot] = useState(false);
  const [voiceMode, setVoiceMode] = useState<"gemini" | "auto" | "qwen">("gemini");
  const [qwenConsent, setQwenConsent] = useState(false);
  const [liveProvider, setLiveProvider] = useState<"gemini" | "qwen" | "deepseek" | null>(null);
  const providerRef = useRef<"gemini" | "qwen" | "deepseek" | null>(null);
  const readyRef = useRef(false);
  const requestedRef = useRef(false);
  const readyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const providerEpochRef = useRef(0);
  useEffect(() => {
    let cancelled = false;
    if (!isAdminAccount) { setQwenPilot(false); setVoiceMode("gemini"); setQwenConsent(false); return; }
    const token = localStorage.getItem("auth_session_token");
    if (!token) return;
    fetch("/api/live/providers", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" })
      .then(r => r.ok ? r.json() : null)
      .then(r => { if (!cancelled) setQwenPilot(r?.qwenPilot === true); })
      .catch(() => { if (!cancelled) setQwenPilot(false); });
    return () => { cancelled = true; };
  }, [isAdminAccount]);
  const [elapsed, setElapsed] = useState(0);
  const [captures, setCaptures] = useState<CaptureItem[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  // BUG CORRIGÉ : processor.onaudioprocess est défini une seule fois au démarrage de l'appel et
  // capturait la valeur de isMuted au moment de sa création (fermeture figée React). Basculer le
  // bouton "muet" en cours d'appel n'avait donc aucun effet réel sur l'envoi audio. On utilise une
  // ref, toujours à jour, lue directement dans le callback.
  const isMutedRef = useRef(false);
  useEffect(() => { isMutedRef.current = isMuted; }, [isMuted]);
  const [speakerEnabled, setSpeakerEnabled] = useState(true);
  const [liveTranscript, setLiveTranscript] = useState<string>("");
  const [liveWhatsappUrl, setLiveWhatsappUrl] = useState<string | null>(null);
  const [livePartCards, setLivePartCards] = useState<Array<{ name: string; slug: string; priceFcfa: number | null; availability: string; photo: string | null; warranty: string | null; compatibility: string | null }>>([]);
  const [liveInputText, setLiveInputText] = useState("");
  const [currentlySpeakingId, setCurrentlySpeakingId] = useState<string | null>(null);

  // Section 10: Integrated Auto-Questioning Loop State
  const [activeLoopSessionId, setActiveLoopSessionId] = useState<string | null>(null);
  const [activeLoopState, setActiveLoopState] = useState<DiagnosticLoopState | null>(null);
  const [activeTurnResponse, setActiveTurnResponse] = useState<GeminiLoopTurnResponse | null>(null);
  const [isLoopLoading, setIsLoopLoading] = useState(false);
  const [showLoopOverlay, setShowLoopOverlay] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const lastSpokenMsgIdRef = useRef<string>("");
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  // Une seule voix à la fois : chaque demande de synthèse reçoit un numéro, et une réponse tardive
  // d'une demande périmée (appel arrêté, nouvelle réponse, interruption) est ignorée au lieu d'être jouée.
  const ttsGenerationRef = useRef(0);
  const ttsAbortRef = useRef<AbortController | null>(null);

  // Register Audio Ad Playback Handler for Priority Audio Ads at Natural Pauses
  useEffect(() => {
    globalAdManager.registerAudioPlaybackHandler((ad) => {
      // Une publicité ne doit JAMAIS s'injecter pendant un appel Live :
      // elle crée une seconde voix et peut être perçue comme une conversation concurrente.
      if (callState === "live" || callState === "connecting") return;
      console.log("[DiagAssistLiveScreen] Playing priority audio ad at natural pause:", ad.title);
      setToast(`📢 Annonce vocale insérée en pause naturelle : ${ad.title}`);
      if (ad.mp3Url) {
        const audio = new Audio(ad.mp3Url);
        audio.play().catch(() => speakText(ad.vocalScript));
      } else if (ad.vocalScript) {
        speakText(ad.vocalScript);
      }
    });
  }, [callState]);

  // ---------------------------------------------------------------------------
  // SECTION 10: CLIENT-SIDE DIAGNOSTIC LOOP FUNCTIONS
  // ---------------------------------------------------------------------------

  /**
   * 1. Demarre une session de diagnostic boucle IA (tous parametres optionnels)
   */
  const startDiagnosticSession = async (
    vehicule?: { marque?: string; modele?: string; moteur?: string; kilometrage?: number },
    dtc?: string[],
    symptome?: string,
    preuvesInitiales?: InitialProof[]
  ) => {
    setIsLoopLoading(true);
    try {
      const token = localStorage.getItem("auth_session_token");
      const res = await fetch("/api/diagnostic/loop/start", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: token ? `Bearer ${token}` : ""
        },
        body: JSON.stringify({
          // BUG CORRIGÉ : un véhicule fictif ("Toyota Corolla") partait systématiquement en absence
          // de paramètre explicite, écrasant silencieusement les vraies infos déjà saisies par
          // l'utilisateur dans le diagnostic initial — Gemini redemandait alors marque/année car
          // la fiche reçue ne correspondait à rien de réel. On utilise maintenant les vraies infos
          // du diagnostic en cours si disponibles, sinon on l'indique honnêtement comme non précisé.
          vehicule: vehicule || (diagnosis?.brandModelInfo
            ? { marque: diagnosis.brandModelInfo, modele: "", moteur: "", kilometrage: 0 }
            : { marque: "Non précisé par l'utilisateur", modele: "", moteur: "", kilometrage: 0 }),
          symptome: symptome || diagnosis?.explanationText || "Recherche de panne en direct atelier",
          codesDtc: dtc || diagnosis?.dtcCodesDetected.map(c => c.code) || [],
          preuvesInitiales: preuvesInitiales || [],
          accountType: localStorage.getItem("account_type") || "mechanic",
        })
      });
      if (isCreditsExhausted(res)) { openCredits({ exhausted: true }); creditsChanged(); return { success: false, message: "Plus de diagnostics disponibles." }; }
      const data = await res.json();
      creditsChanged();
      if (data.success) {
        setActiveLoopSessionId(data.sessionId);
        setActiveLoopState(data.state);
        setActiveTurnResponse(data.response);
        setShowLoopOverlay(true);
        setToast("✓ Diagnostic guidé activé en direct.");
        if (data.response?.next_question) {
          setLiveTranscript((prev) => prev + (prev ? "\n" : "") + "DiagAssist (Diagnostic): " + data.response.next_question);
        }
      }
      return data;
    } catch (err) {
      console.error("Error starting diagnostic session:", err);
    } finally {
      setIsLoopLoading(false);
    }
  };

  /**
   * 2. Envoie la reponse au tour en cours
   */
  const submitReponse = async (
    sId: string,
    tour: number,
    reponse: string,
    responseType: "texte" | "photo" | "audio" = "texte",
    file?: string,
    mimeType?: string
  ) => {
    setIsLoopLoading(true);
    try {
      const token = localStorage.getItem("auth_session_token");
      const res = await fetch("/api/diagnostic/loop/step", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: token ? `Bearer ${token}` : ""
        },
        body: JSON.stringify({
          sessionId: sId,
          userResponse: reponse,
          responseType,
          file,
          mimeType
        })
      });
      const data = await res.json();
      if (data.success) {
        setActiveLoopState(data.state);
        setActiveTurnResponse(data.response);
        if (data.response?.next_question) {
          setLiveTranscript((prev) => prev + (prev ? "\n" : "") + "DiagAssist (Test suivant): " + data.response.next_question);
        }
      }
      return data;
    } catch (err) {
      console.error("Error submitting response:", err);
    } finally {
      setIsLoopLoading(false);
    }
  };

  /**
   * 3. Mode 'j'ai deja teste' — Injecte un lot de preuves groupees a tout moment
   */
  const submitPreuvesGroupees = async (sId: string, preuves: InitialProof[]) => {
    setIsLoopLoading(true);
    try {
      const token = localStorage.getItem("auth_session_token");
      const res = await fetch("/api/diagnostic/loop/step", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: token ? `Bearer ${token}` : ""
        },
        body: JSON.stringify({
          sessionId: sId,
          userResponse: `Preuves groupees fournies (${preuves.length} tests): ` + preuves.map(p => `${p.test}: ${p.valeur || p.contenu}`).join("; "),
          responseType: "texte"
        })
      });
      const data = await res.json();
      if (data.success) {
        setActiveLoopState(data.state);
        setActiveTurnResponse(data.response);
        setToast("✓ Preuves groupees integrees au diagnostic.");
      }
      return data;
    } catch (err) {
      console.error("Error submitting grouped proofs:", err);
    } finally {
      setIsLoopLoading(false);
    }
  };

  /**
   * 4. Recupere l'etat courant de la session
   */
  const getSessionState = async (sId: string) => {
    try {
      const res = await fetch(`/api/diagnostic/loop/session/${sId}`);
      const data = await res.json();
      if (data.success) {
        setActiveLoopState(data.session);
      }
      return data;
    } catch (err) {
      console.error("Error getting session state:", err);
    }
  };

  /**
   * 5. Declenche la phase de validation post-reparation
   */
  const confirmerReparation = async (sId: string) => {
    setIsLoopLoading(true);
    try {
      const token = localStorage.getItem("auth_session_token");
      const res = await fetch("/api/diagnostic/loop/step", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: token ? `Bearer ${token}` : ""
        },
        body: JSON.stringify({
          sessionId: sId,
          userResponse: "Reparation effectuee, redemarrage moteur effectue.",
          isPostRepairConfirmed: true
        })
      });
      const data = await res.json();
      if (data.success) {
        setActiveLoopState(data.state);
        setActiveTurnResponse(data.response);
        setToast("✓ Validation post-reparation initiee.");
      }
      return data;
    } catch (err) {
      console.error("Error confirming repair:", err);
    } finally {
      setIsLoopLoading(false);
    }
  };

  // Refs for Web Audio Live & WebSocket
  const wsRef = useRef<WebSocket | null>(null);
  // Rapport chargé ou changé PENDANT l'appel : on le transmet tout de suite à l'IA.
  const lastReportSentRef = useRef<Diagnosis | null | undefined>(diagnosis);
  useEffect(() => {
    if (lastReportSentRef.current === diagnosis) return;
    lastReportSentRef.current = diagnosis;
    const ws = wsRef.current;
    if (diagnosis && ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "context", diagnosticContext: buildReportContext(diagnosis) }));
    }
  }, [diagnosis]);
  // Reconnexion automatique si la connexion WebSocket coupe de façon inattendue (courant en
  // 4G dégradée/3G) pendant un appel toujours en cours — jusqu'à 2 tentatives.
  const reconnectAttemptsRef = useRef(0);
  const resumeHandleRef = useRef<string | null>(null);
  const transcriptSpeakerRef = useRef<"user" | "model" | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inactivityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inactivityHandledRef = useRef(false);
  const callGenerationRef = useRef(0);
  const audioCtxInputRef = useRef<AudioContext | null>(null);
  const audioCtxOutputRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);

  // Synchronize internal callState with isLiveActive
  useEffect(() => {
    if (isLiveActive && callState === "idle") {
      startLiveCallSession();
    } else if (!isLiveActive && callState !== "idle" && !requestedRef.current) {
      stopLiveCallSession();
    }
  }, [isLiveActive]);

  useEffect(() => {
    if (callState === "live") {
      timerRef.current = setInterval(() => setElapsed((e) => e + 1), 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
      if (callState === "idle") setElapsed(0);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [callState]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  // Scroll to bottom when chat history or transcript updates
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatHistory, liveTranscript]);

  // Helper: Convert Float32Array PCM to Base64 Int16 for Gemini Live
  const pcmToBase64 = (float32Array: Float32Array): string => {
    const buffer = new ArrayBuffer(float32Array.length * 2);
    const view = new DataView(buffer);
    for (let i = 0; i < float32Array.length; i++) {
      const s = Math.max(-1, Math.min(1, float32Array[i]));
      const intSample = s < 0 ? s * 0x8000 : s * 0x7FFF;
      view.setInt16(i * 2, intSample, true);
    }
    let binary = "";
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  };

  // Stop any playing audio buffer sources (for interruption / barge-in)
  // Si l'utilisateur ne commence pas réellement le diagnostic dans les 20 secondes,
  // on évite de laisser le micro ouvert inutilement et on prépare le prochain appel.
  const armLiveInactivityTimer = () => {
    if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
    inactivityTimerRef.current = setTimeout(() => {
      if (inactivityHandledRef.current || !readyRef.current || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
      inactivityHandledRef.current = true;
      // Aucun appel TTS à un deuxième fournisseur pendant le Live.
      endLiveCall("Session terminée : préparez les informations du véhicule avant de rappeler.");
    }, 180000); // 3 min : un mécano a souvent les mains prises, 20 s coupait l'appel trop vite
  };

  const resetLiveInactivityTimer = () => {
    inactivityHandledRef.current = false;
    armLiveInactivityTimer();
  };

  const stopAllAudioPlayback = () => {
    activeSourcesRef.current.forEach((src) => {
      try { src.stop(); } catch (e) {}
    });
    activeSourcesRef.current = [];
    nextStartTimeRef.current = 0;
  };

  // Play chunk of 24kHz raw Int16 PCM audio from Gemini Live
  const playAudioChunk = (base64Data: string) => {
    if (!speakerEnabled) return;
    if (ttsAudioRef.current || ttsAbortRef.current) stopSpeech(); // la voix du direct prend la main
    if (!audioCtxOutputRef.current) return;
    const ctx = audioCtxOutputRef.current;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});

    try {
      const binary = atob(base64Data);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const int16Array = new Int16Array(bytes.buffer);
      const float32 = new Float32Array(int16Array.length);
      for (let i = 0; i < int16Array.length; i++) {
        float32[i] = int16Array[i] / 32768.0;
      }

      const buffer = ctx.createBuffer(1, float32.length, 24000);
      buffer.copyToChannel(float32, 0);

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      activeSourcesRef.current.push(source);

      source.onended = () => {
        activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
      };

      const now = ctx.currentTime;
      let startTime = nextStartTimeRef.current;
      // BUG/AMÉLIORATION : marge de sécurité augmentée (0.02s → 0.12s) pour absorber les à-coups
      // réseau en 4G dégradée/3G. Un peu plus de latence au profit d'une voix qui ne hache plus.
      if (startTime < now) {
        startTime = now + 0.12; // 0.3 s créait un trou audible à chaque à-coup réseau
      }
      source.start(startTime);
      nextStartTimeRef.current = startTime + buffer.duration;
    } catch (err) {
      console.error("[LiveAudio] Error playing audio chunk:", err);
    }
  };

  // En mode secours le texte peut être long : à voix haute on ne lit que les deux premières phrases
  // (règle DiagAssist : 2 phrases max), le texte complet reste affiché dans la transcription.
  const voiceExcerpt = (text: string): string => {
    const flat = text.replace(/\s+/g, " ").trim();
    const sentences = flat.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) || [flat];
    let out = "";
    for (const sentence of sentences.slice(0, 2)) {
      if ((out + sentence).length > 280 && out) break;
      out += sentence;
    }
    return out.trim().slice(0, 320);
  };

  // Coupe toute synthèse vocale : demande en cours au serveur, audio joué, voix locale du navigateur.
  const stopSpeech = () => {
    ttsGenerationRef.current++;
    try { ttsAbortRef.current?.abort(); } catch {}
    ttsAbortRef.current = null;
    if (ttsAudioRef.current) {
      try { ttsAudioRef.current.pause(); } catch {}
      ttsAudioRef.current = null;
    }
    try { window.speechSynthesis?.cancel(); } catch {}
    setCurrentlySpeakingId(null);
    globalAdManager.setGeminiSpeakingStatus(false);
  };

  // Repli : synthèse vocale locale du navigateur (voix robotique de l'appareil), utilisée
  // uniquement quand la voix cloud échoue (API indisponible, pas de connexion, etc.).
  const speakTextLocal = (cleanText: string, msgId?: string) => {
    if (!("speechSynthesis" in window)) {
      console.warn("Speech synthesis is not supported in this browser.");
      return;
    }
    try {
      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = "fr-FR";
      utterance.rate = 1.0;
      utterance.pitch = 1.0;

      const voices = window.speechSynthesis.getVoices();
      const frVoice = voices.find((v) => v.lang.toLowerCase().startsWith("fr"));
      if (frVoice) {
        utterance.voice = frVoice;
      }

      utterance.onstart = () => {
        if (msgId) setCurrentlySpeakingId(msgId);
        globalAdManager.setGeminiSpeakingStatus(true);
      };

      utterance.onend = () => {
        setCurrentlySpeakingId(null);
        globalAdManager.setGeminiSpeakingStatus(false); // Natural pause! Triggers pending priority audio ads
        maybeTriggerAutomaticVocalAd();
      };

      utterance.onerror = (e) => {
        console.warn("SpeechSynthesis error:", e);
        setCurrentlySpeakingId(null);
        globalAdManager.setGeminiSpeakingStatus(false);
      };

      window.speechSynthesis.speak(utterance);
    } catch (e) {
      console.error("SpeechSynthesis error:", e);
    }
  };

  // Lit le texte à voix haute. Essaie d'abord la voix cloud Google Neural2 (bien plus naturelle
  // que la synthèse locale robotique du téléphone, utilisée jusqu'ici pour tout le vocal de cet
  // écran) via /api/tts, et ne retombe sur la voix locale que si l'appel échoue.
  const speakText = async (rawText: string, msgId?: string) => {
    if (!speakerEnabled) return;

    const cleanText = cleanPhoneticText(rawText);
    if (!cleanText) return;

    stopAllAudioPlayback(); // jamais deux voix en même temps : on coupe aussi la voix du direct
    stopSpeech();
    const gen = ttsGenerationRef.current;
    const controller = new AbortController();
    ttsAbortRef.current = controller;

    try {
      const token = localStorage.getItem("auth_session_token");
      const preferredVoice = localStorage.getItem("preferred_speech_voice") || "fr-FR-Neural2-B";
      const response = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token || ""}` },
        body: JSON.stringify({ text: cleanText, voiceName: preferredVoice }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("Réponse invalide de l'API de synthèse vocale.");
      const data = await response.json();
      if (gen !== ttsGenerationRef.current) return; // appel arrêté ou voix remplacée pendant l'attente
      if (!data.success || !data.audioContent) throw new Error(data.message || "Pas d'audio renvoyé.");

      const audioObj = new Audio(`data:${data.mimeType || "audio/mp3"};base64,${data.audioContent}`);
      ttsAudioRef.current = audioObj;

      audioObj.onplay = () => {
        if (msgId) setCurrentlySpeakingId(msgId);
        globalAdManager.setGeminiSpeakingStatus(true);
      };
      audioObj.onended = () => {
        setCurrentlySpeakingId(null);
        globalAdManager.setGeminiSpeakingStatus(false);
        maybeTriggerAutomaticVocalAd();
      };
      audioObj.onerror = () => {
        setCurrentlySpeakingId(null);
        globalAdManager.setGeminiSpeakingStatus(false);
        if (gen === ttsGenerationRef.current) speakTextLocal(cleanText, msgId);
      };

      await audioObj.play();
    } catch (err) {
      if (gen !== ttsGenerationRef.current || (err as any)?.name === "AbortError") return;
      console.warn("Échec de la synthèse vocale cloud, repli sur la voix locale du navigateur :", err);
      speakTextLocal(cleanText, msgId);
    }
  };

  // Garde l'écran allumé pendant l'appel live : sinon le téléphone se verrouille et le navigateur
  // coupe le son jusqu'au déverrouillage. Le verrou est perdu quand l'onglet passe en arrière-plan,
  // donc on le redemande au retour.
  useEffect(() => {
    if (callState !== "live") return;
    let sentinel: any = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        if (!("wakeLock" in navigator) || document.visibilityState !== "visible") return;
        const lock = await (navigator as any).wakeLock.request("screen");
        if (cancelled) { lock.release().catch(() => {}); return; }
        sentinel = lock;
      } catch (e) {}
    };
    // Élément audio silencieux en boucle + MediaSession : le navigateur considère la page comme
    // "en lecture" et suspend moins agressivement l'audio quand on change de fenêtre.
    let keepAlive: HTMLAudioElement | null = null;
    try {
      const sr = 8000;
      const wav = new Uint8Array(44 + sr); // 1 s de silence 8 bits mono
      const dv = new DataView(wav.buffer);
      const str = (o: number, t: string) => { for (let i = 0; i < t.length; i++) dv.setUint8(o + i, t.charCodeAt(i)); };
      str(0, "RIFF"); dv.setUint32(4, 36 + sr, true); str(8, "WAVEfmt ");
      dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
      dv.setUint32(24, sr, true); dv.setUint32(28, sr, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true);
      str(36, "data"); dv.setUint32(40, sr, true); wav.fill(128, 44);
      let bin = ""; wav.forEach((b) => { bin += String.fromCharCode(b); });
      keepAlive = new Audio(`data:audio/wav;base64,${btoa(bin)}`);
      keepAlive.loop = true;
      keepAlive.volume = 0.01;
      keepAlive.play().catch(() => {});
      if ("mediaSession" in navigator) {
        (navigator as any).mediaSession.metadata = new (window as any).MediaMetadata({ title: "DiagAssist - appel en cours" });
      }
    } catch (e) {}
    const resumeAudio = () => {
      for (const ref of [audioCtxOutputRef, audioCtxInputRef]) {
        const c = ref.current;
        if (c && c.state === "suspended") c.resume().catch(() => {});
      }
      keepAlive?.play().catch(() => {});
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") acquire();
      resumeAudio();
    };
    acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      try { sentinel?.release(); } catch (e) {}
      try { keepAlive?.pause(); } catch (e) {}
    };
  }, [callState]);

  // Auto-read new model responses from chatHistory when not in live WS mode
  useEffect(() => {
    if (callState !== "idle") return; // Pendant le Live, une seule voix.
    if (chatHistory.length > 0) {
      const lastMsg = chatHistory[chatHistory.length - 1];
      if (lastMsg.role === "model" && lastMsg.id !== lastSpokenMsgIdRef.current) {
        lastSpokenMsgIdRef.current = lastMsg.id;
        playNotificationSound();
        speakText(lastMsg.text, lastMsg.id);
      }
    }
  }, [chatHistory, callState, speakerEnabled]);

  // Démarrer le pont vocal ; le navigateur n'envoie rien avant confirmation du fournisseur.
  const startLiveCallSession = async () => {
    if (voiceMode !== "gemini" && (!qwenPilot || !qwenConsent)) {
      setToast("Confirmez l’utilisation de Qwen/Alibaba Cloud avant de démarrer.");
      setIsLiveActive(false);
      return;
    }
    if (!requestedRef.current) reconnectAttemptsRef.current = 0;
    requestedRef.current = true;
    setIsLiveActive(false); // published state reflects the upstream confirmation, not a request.
    readyRef.current = false;
    providerEpochRef.current++;
    providerRef.current = null;
    setLiveProvider(null);
    const generation = ++callGenerationRef.current;
    // Ne jamais laisser une ancienne session audio/WebSocket survivre à une reconnexion.
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    stopAllAudioPlayback();
    stopSpeech();
    setCallState("connecting");
    setLiveWhatsappUrl(null);
    playMicStartSound();

    try {
      // 1. Acquire mic stream
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (generation !== callGenerationRef.current || !requestedRef.current) {
        stream.getTracks().forEach(track => track.stop()); return;
      }
      micStreamRef.current = stream;

      // 2. Audio Contexts (16kHz for input mic, 24kHz for Gemini output)
      const inputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      audioCtxInputRef.current = inputCtx;

      const outputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      audioCtxOutputRef.current = outputCtx;
      nextStartTimeRef.current = 0;

      // BUG CORRIGÉ : certains navigateurs créent l'AudioContext en état "suspended" — le son ne
      // joue alors jamais, silencieusement, même si tout le reste du code fonctionne correctement
      // (texte affiché normalement). On force explicitement la reprise des deux contextes.
      if (inputCtx.state === "suspended") await inputCtx.resume();
      if (outputCtx.state === "suspended") await outputCtx.resume();
      if (generation !== callGenerationRef.current || !requestedRef.current) {
        stream.getTracks().forEach(track => track.stop());
        try { await inputCtx.close(); } catch {}
        try { await outputCtx.close(); } catch {}
        return;
      }

      // 3. Connect WebSocket
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const authToken = localStorage.getItem("auth_session_token") || "";
      // Le token voyage dans le sous-protocole (pas dans l'URL, donc pas dans les journaux de proxy).
      const wsUrl = `${protocol}//${window.location.host}/api/live-ws`;
      const ws = /^[A-Za-z0-9]+$/.test(authToken)
        ? new WebSocket(wsUrl, [`auth.${authToken}`])
        : new WebSocket(`${wsUrl}?token=${encodeURIComponent(authToken)}`);
      wsRef.current = ws;
      armReadyTimeout(generation);
      attachHpWebBridge(ws); // navigation HP-Web via l'extension du navigateur, si installée

      ws.onopen = () => {
        if (generation !== callGenerationRef.current || wsRef.current !== ws) {
          try { ws.close(); } catch {}
          return;
        }
        console.log("[LiveWS] Pont WebSocket ouvert ; attente du fournisseur.");

        const contextText = buildReportContext(diagnosis);

        ws.send(JSON.stringify({
          type: "start",
          diagnosticContext: contextText,
          resumeHandle: voiceMode === "gemini" ? resumeHandleRef.current || undefined : undefined,
          voiceMode,
          qwenConsent: voiceMode !== "gemini" && qwenConsent,
        }));
        armReadyTimeout(generation);
        setToast("Connexion au moteur vocal…");
      };

      ws.onmessage = (event) => {
        if (generation !== callGenerationRef.current || wsRef.current !== ws || !requestedRef.current) return;
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "switching") {
            readyRef.current = false;
            providerEpochRef.current++;
            providerRef.current = null;
            setCaptures(c => c.map(x => x.status === "envoi" ? {...x, status: "erreur"} : x));
            setIsLiveActive(false);
            setLiveProvider(null);
            resumeHandleRef.current = null;
            stopAllAudioPlayback();
            stopSpeech();
            transcriptSpeakerRef.current = null;
            if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
            setCallState("connecting");
            armReadyTimeout(generation);
            setToast(`Basculement vocal vers ${msg.provider === "qwen" ? "Qwen" : "Gemini"}… Micro suspendu.`);
          } else if (msg.type === "connected") {
            if (readyTimerRef.current) clearTimeout(readyTimerRef.current);
            readyTimerRef.current = null;
            const provider = msg.fallback === "deepseek" ? "deepseek" : msg.provider === "qwen" ? "qwen" : "gemini";
            providerRef.current = provider;
            setLiveProvider(provider);
            readyRef.current = true;
            if (provider !== "gemini") resumeHandleRef.current = null;
            setCallState("live");
            setIsLiveActive(true);
            resetLiveInactivityTimer();
            playNotificationSound();
            const label = provider === "qwen" ? "Qwen Live" : provider === "gemini" ? "Gemini Live" : "DeepSeek (texte, sans micro)";
            setToast(msg.switched ? `Moteur changé : ${label}. Répétez votre dernière question.` : `${label} connecté. ${provider === "deepseek" ? "Tapez votre question." : "Vous pouvez parler."}`);
          } else if (msg.type === "audio" && readyRef.current && providerRef.current !== "deepseek") {
            globalAdManager.setGeminiSpeakingStatus(true);
            playAudioChunk(msg.audio);
          } else if (msg.type === "resumeHandle") {
            resumeHandleRef.current = typeof msg.handle === "string" ? msg.handle : null;
          } else if (msg.type === "limit") {
            // Limite atteinte côté serveur : pas de reconnexion automatique.
            reconnectAttemptsRef.current = 99;
            setToast(msg.message || "Limite d'appel atteinte.");
          } else if (msg.type === "interrupted") {
            globalAdManager.setGeminiSpeakingStatus(false);
            stopAllAudioPlayback();
            stopSpeech();
          } else if (msg.type === "outputTranscript" || msg.type === "inputTranscript") {
            // Fragments de transcription : on complète la ligne en cours tant que le même
            // interlocuteur parle, puis on passe à la ligne quand la parole change.
            const speaker = msg.type === "outputTranscript" ? "model" : "user";
            const frag = String(msg.text || "");
            if (frag) {
              resetLiveInactivityTimer(); // l'IA qui parle compte aussi comme activité
              const sameSpeaker = transcriptSpeakerRef.current === speaker;
              transcriptSpeakerRef.current = speaker;
              setLiveTranscript((prev) =>
                sameSpeaker ? prev + frag : prev + (prev ? "\n" : "") + (speaker === "model" ? "DiagAssist: " : "Mécano: ") + frag.trimStart()
              );
            }
          } else if (msg.type === "userTranscript") {
            if (msg.text?.trim()) { resetLiveInactivityTimer(); stopSpeech(); } // le mécano parle : on se tait
            setLiveTranscript((prev) => prev + (prev ? "\n" : "") + "Mécano: " + msg.text);
          } else if (msg.type === "text") {
            setLiveTranscript((prev) => prev + (prev ? "\n" : "") + "DiagAssist: " + msg.text);
            // Mode secours (DeepSeek, texte seul) : pas d'audio natif, on lit la réponse à voix haute
            // via /api/tts (Gemini TTS), avec repli sur la voix locale du navigateur.
            if (msg.fallback === "deepseek" && msg.text) {
              speakText(voiceExcerpt(String(msg.text)));
            }
          } else if (msg.type === "turnComplete") {
            transcriptSpeakerRef.current = null;
            // En Live, aucune publicité ou autre voix ne doit être injectée.
            globalAdManager.setGeminiSpeakingStatus(false);
          } else if (msg.type === "partCards") {
            // Cartes pièces envoyées par l'agent (photo, prix, disponibilité).
            if (Array.isArray(msg.cards)) setLivePartCards(msg.cards.slice(0, 3));
          } else if (msg.type === "whatsappLink") {
            // Le diagnostic vient d'être enregistré côté serveur ; le mécanicien envoie lui-même
            // le récapitulatif en un tap (pas d'envoi automatique côté serveur, par choix explicite).
            setLiveWhatsappUrl(msg.url);
          } else if (msg.type === "mediaAck") {
            setToast(msg.message || "Image reçue par le pont vocal.");
            if (typeof msg.captureId === "string") {
              setCaptures(c => c.map(x => x.id === msg.captureId ? {...x, status: msg.status === "ok" ? "ok" : "erreur"} : x));
            }
          } else if (msg.type === "error") {
            setToast(`Avertissement : ${msg.message}`);
          }
        } catch (err) {
          console.error("WS message parse error:", err);
        }
      };

      ws.onerror = (err) => {
        if (generation !== callGenerationRef.current || wsRef.current !== ws) return;
        console.warn("WebSocket Live error:", err);
        // Ne pas lancer une deuxième voix locale ici : on attend onclose et sa reconnexion.
        setToast("Connexion vocale instable — reconnexion en cours...");
      };

      ws.onclose = (ev) => {
        if (generation !== callGenerationRef.current || wsRef.current !== ws) return;
        const shouldRetry = voiceMode === "gemini" && requestedRef.current && reconnectAttemptsRef.current < 2 &&
          ![4001, 4008, 4009, 4010].includes(ev.code);
        readyRef.current = false;
        releaseLiveResources();
        setIsLiveActive(false);
        if (shouldRetry) {
          reconnectAttemptsRef.current += 1;
          setCallState("connecting");
          setToast(`Connexion interrompue — nouvelle tentative (${reconnectAttemptsRef.current}/2)...`);
          reconnectTimerRef.current = setTimeout(() => {
            reconnectTimerRef.current = null;
            if (generation === callGenerationRef.current && requestedRef.current) void startLiveCallSession();
          }, 900);
        } else {
          endLiveCall(ev.code === 4010 ? "Moteurs vocaux indisponibles. Redémarrez l’appel." : "Connexion terminée. Appuyez pour rappeler.");
        }
      };

      // 4. Stream Mic PCM
      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(2048, 1, 1);
      processorRef.current = processor;

      source.connect(processor);
      processor.connect(inputCtx.destination);

      processor.onaudioprocess = (e) => {
        if (generation === callGenerationRef.current && readyRef.current && providerRef.current !== "deepseek" && ws.readyState === WebSocket.OPEN && !isMutedRef.current) {
          // AMÉLIORATION : en connexion faible (4G dégradée/3G), l'envoi du micro peut prendre du
          // retard sur le WebSocket. Sans garde-fou, les paquets s'accumulent en file d'attente et
          // arrivent de plus en plus en retard — Gemini "n'entend plus bien" ce qui vient de se
          // dire. On saute ce paquet-ci plutôt que de laisser la file grossir indéfiniment ; mieux
          // vaut perdre un fragment de 128ms que désynchroniser toute la conversation.
          if (ws.bufferedAmount > 65536) {
            return;
          }
          const inputData = e.inputBuffer.getChannelData(0);
          const base64 = pcmToBase64(inputData);
          ws.send(JSON.stringify({ type: "audio", audio: base64 }));
        }
      };

    } catch (err: any) {
      if (generation !== callGenerationRef.current) return;
      console.warn("Démarrage vocal impossible.");
      endLiveCall("Micro ou moteur vocal indisponible. Vérifiez les autorisations et réessayez.");
    }
  };

  const armReadyTimeout = (generation: number) => {
    if (readyTimerRef.current) clearTimeout(readyTimerRef.current);
    readyTimerRef.current = setTimeout(() => {
      if (generation === callGenerationRef.current && !readyRef.current) endLiveCall("Le moteur vocal n’a pas confirmé la connexion. Réessayez.");
    }, 35000);
  };

  const releaseLiveResources = () => {
    readyRef.current = false;
    providerEpochRef.current++;
    providerRef.current = null;
    setLiveProvider(null);
    if (readyTimerRef.current) clearTimeout(readyTimerRef.current);
    readyTimerRef.current = null;
    if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
    inactivityTimerRef.current = null;
    inactivityHandledRef.current = false;
    const ws = wsRef.current;
    wsRef.current = null;
    try { ws?.close(); } catch {}
    try { micStreamRef.current?.getTracks().forEach(track => track.stop()); } catch {}
    micStreamRef.current = null;
    try { processorRef.current?.disconnect(); } catch {}
    processorRef.current = null;
    try { audioCtxInputRef.current?.close(); } catch {}
    audioCtxInputRef.current = null;
    stopAllAudioPlayback();
    try { audioCtxOutputRef.current?.close(); } catch {}
    audioCtxOutputRef.current = null;
    stopSpeech();
    globalAdManager.setGeminiSpeakingStatus(false);
    setCaptures(c => c.map(x => x.status === "envoi" ? {...x, status: "erreur"} : x));
  };
  const endLiveCall = (message: string) => {
    requestedRef.current = false;
    callGenerationRef.current++;
    resumeHandleRef.current = null;
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    reconnectTimerRef.current = null;
    releaseLiveResources();
    setLivePartCards([]);
    setCallState("idle");
    setIsLiveActive(false);
    setCurrentlySpeakingId(null);
    setToast(message);
  };
  const stopLiveCallSession = () => {
    playMicStopSound();
    endLiveCall("Appel vocal terminé.");
  };

  useEffect(() => () => {
    requestedRef.current = false;
    callGenerationRef.current++;
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    releaseLiveResources();
  }, []);

  // Ne pas confondre WebSocket ouvert et moteur vocal effectivement prêt.
  const isLiveSessionActive = (): boolean => {
    return readyRef.current && wsRef.current !== null && wsRef.current.readyState === WebSocket.OPEN;
  };

  // Dedicated function for sending an image during an active Gemini Live call via sendRealtimeInput
  const sendImageDuringLive = async (base64Data: string, mimeType: string, fileName: string, captureId: string) => {
    if (!isLiveSessionActive() || !wsRef.current) {
      throw new Error("Session Gemini Live inexistante ou déconnectée");
    }

    if (providerRef.current === "qwen" && (mimeType !== "image/jpeg" || base64Data.length > 750_000)) {
      throw new Error("Qwen pilote : JPEG de moins de 550 Ko uniquement.");
    }
    wsRef.current.send(JSON.stringify({
      type: "image",
      data: base64Data,
      mimeType,
      captureId,
    }));
  };

  // Automatic Vocal Ad Triggering between AI messages (respects priority, interval, and max limits)
  const maybeTriggerAutomaticVocalAd = () => {
    // Les appels Live sont strictement mono-voix : aucune annonce commerciale pendant le duplex.
    if (callState === "live" || callState === "connecting") return;
    const queuedAd = globalAdManager.playAudioAd({
      userPlan: isPremiumActive ? "premium" : undefined,
      force: false
    });

    if (queuedAd) {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({
          type: "triggerVocalAd",
          offerScript: queuedAd.vocalScript,
          adVoicePrompt: queuedAd.adVoicePrompt,
        }));
        setToast(`📢 Annonce vocale prioritaire insérée : ${queuedAd.title}`);
      } else {
        setToast(`📢 Pub audio MP3 insérée dans la file prioritaire : ${queuedAd.title}`);
      }
    }
  };

  // Main image handler handling both Live active and Live inactive scenarios cleanly
  const handleImageInput = async (file: File) => {
    if (requestedRef.current && !readyRef.current) { setToast("Attendez la confirmation du moteur vocal avant d’envoyer."); return; }
    if (file.size > 25 * 1024 * 1024) {
      setToast("⚠️ Fichier trop volumineux (25 Mo max).");
      return;
    }

    const kind = fileKind(file);
    const mimeType = file.type || (kind === "image" ? "image/jpeg" : "application/octet-stream");

    // Display immediate feedback
    setToast(`📷 Envoi de ${file.name}...`);

    const uploadEpoch = providerEpochRef.current;
    const wasLive = requestedRef.current;
    const reader = new FileReader();
    reader.onload = async () => {
      if (uploadEpoch !== providerEpochRef.current || wasLive !== requestedRef.current) { setToast("Moteur changé. Sélectionnez de nouveau la photo après connexion."); return; }
      const dataUrl = reader.result as string;
      const base64Data = dataUrl.split(",")[1];

      const newItem: CaptureItem = {
        id: nextId(),
        kind,
        url: dataUrl,
        status: "envoi",
        base64: base64Data,
        mimeType,
        fileName: file.name,
      };

      setCaptures((c) => [...c, newItem]);

      if (isLiveSessionActive()) {
        // --- 1. SESSION LIVE ACTIVE ---
        // Send image via sendRealtimeInput without interrupting the Live session or changing state
        try {
          if (kind !== "image") throw new Error("Seules les photos sont acceptées pendant le vocal.");
          const bitmap = await createImageBitmap(file);
          let jpeg: string;
          try {
            const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(bitmap.width * scale));
            canvas.height = Math.max(1, Math.round(bitmap.height * scale));
            const context = canvas.getContext("2d");
            if (!context) throw new Error("Conversion JPEG indisponible.");
            context.fillStyle = "#fff"; context.fillRect(0, 0, canvas.width, canvas.height);
            context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            jpeg = canvas.toDataURL("image/jpeg", 0.8).split(",")[1];
          } finally { bitmap.close(); }
          if (uploadEpoch !== providerEpochRef.current) throw new Error("Moteur changé.");
          await sendImageDuringLive(jpeg, "image/jpeg", file.name, newItem.id);
          window.setTimeout(() => setCaptures(c => c.map(x => x.id === newItem.id && x.status === "envoi" ? {...x, status: "erreur"} : x)), 45000);
          setToast("Image envoyée au pont ; confirmation attendue…");
        } catch (err) {
          console.error("Erreur lors de l'envoi de l'image à Gemini Live:", err);
          setToast(providerRef.current === "qwen" ? "Qwen : JPEG de moins de 550 Ko uniquement." : "Impossible d’envoyer la photo. Vérifiez la session.");
          setCaptures(c => c.map(x => x.id === newItem.id ? {...x, status: "erreur"} : x));
        }
      } else if (requestedRef.current) {
        setCaptures(c => c.filter(x => x.id !== newItem.id));
        setToast("Moteur en connexion : renvoyez l’image après confirmation.");
      } else {
        // --- 2. SESSION LIVE INACTIVE ---
        // Add image to initial context / chat history for upcoming call
        try {
          const accepted = await onSendMessage(
            `Fichier joint pour analyse : ${file.name}`,
            base64Data,
            mimeType,
            file.name
          );
          if (!accepted) throw new Error("Photo non analysée.");
          setToast(`✓ Photo ajoutée au contexte initial (${file.name}).`);
          setCaptures((c) =>
            c.map((x) => (x.id === newItem.id ? { ...x, status: "ok" } : x))
          );
        } catch (err) {
          console.error("Erreur lors de l'envoi de l'image au contexte:", err);
          setToast("⚠️ Erreur lors de l'envoi du fichier.");
          setCaptures(c => c.map(x => x.id === newItem.id ? {...x, status: "erreur"} : x));
        }
      }
    };

    reader.onerror = () => setToast("Lecture du fichier impossible.");
    reader.readAsDataURL(file);
  };

  const handleFiles = (fileList: FileList) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    if (files.length > 1 && !requestedRef.current) { setToast("En diagnostic écrit, envoyez une photo à la fois."); return; }
    files.forEach((file) => handleImageInput(file));
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!liveInputText.trim() || isSendingChat) return;
    if (requestedRef.current && !readyRef.current) { setToast("Attendez la connexion vocale."); return; }
    if (providerRef.current === "qwen") { setToast("Qwen Live pilote : posez votre question à l’oral."); return; }
    const text = liveInputText.trim();
    setLiveInputText("");

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "text", text }));
      setLiveTranscript((prev) => prev + (prev ? "\n" : "") + "Mécano: " + text);
    } else {
      if (!await onSendMessage(text)) setLiveInputText(text);
    }
  };

  return (
    <div
      style={{
        fontFamily: "'Inter', sans-serif",
        background: T.bg,
        color: T.text,
        minHeight: "82vh",
        display: "flex",
        flexDirection: "column",
        maxWidth: 520,
        margin: "0 auto",
        position: "relative",
        overflow: "hidden",
        borderRadius: 24,
        border: `1px solid ${T.border}`,
        boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.7)",
      }}
    >
      <style>{FONT_IMPORT}{`
        @keyframes pulseRing {
          0% { box-shadow: 0 0 0 0 rgba(255,122,41,0.5); }
          70% { box-shadow: 0 0 0 22px rgba(255,122,41,0); }
          100% { box-shadow: 0 0 0 0 rgba(255,122,41,0); }
        }
        @keyframes pulseRingLive {
          0% { box-shadow: 0 0 0 0 rgba(62,213,152,0.5); }
          70% { box-shadow: 0 0 0 26px rgba(62,213,152,0); }
          100% { box-shadow: 0 0 0 0 rgba(62,213,152,0); }
        }
        @keyframes bar1 { 0%,100% { height: 10px; } 50% { height: 26px; } }
        @keyframes bar2 { 0%,100% { height: 22px; } 50% { height: 8px; } }
        @keyframes bar3 { 0%,100% { height: 14px; } 50% { height: 30px; } }
        @keyframes bar4 { 0%,100% { height: 26px; } 50% { height: 12px; } }
        @keyframes dotBlink { 0%,100% { opacity:1; } 50% { opacity:0.35; } }
        @keyframes slideUp { from { opacity:0; transform: translateY(8px);} to { opacity:1; transform: translateY(0);} }
        .cap-in { animation: slideUp 0.25s ease-out; }
        .attach-glow { animation: pulseRing 2.4s infinite; }
        ::-webkit-scrollbar { width: 5px; height: 5px; }
        ::-webkit-scrollbar-thumb { background: ${T.border}; border-radius: 4px; }
      `}</style>

      {/* HEADER — marque DiagAssist PRO */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "14px 16px",
          borderBottom: `1px solid ${T.border}`,
          background: T.panel,
        }}
      >
        <div
          style={{
            width: 34,
            height: 34,
            borderRadius: 10,
            overflow: "hidden",
            background: "#fff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            boxShadow: `0 4px 12px ${T.accentDim}`,
          }}
        >
          <img src="/icon-logo-192.png" alt="DiagAssist" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 14, display: "flex", alignItems: "center", gap: 6 }}>
            {assistantName}
            <span
              style={{
                fontSize: 9,
                fontFamily: "'Barlow Condensed', sans-serif",
                letterSpacing: 0.5,
                color: T.accent,
                border: `1px solid ${T.accent}`,
                borderRadius: 4,
                padding: "1px 5px",
                fontWeight: 700,
              }}
            >
              PRO
            </span>
          </div>
          <div style={{ fontSize: 11, color: T.muted }}>Copilote vocal · Duplex temps réel</div>
        </div>

        {/* Toggles Micro & Haut-parleur */}
        <div style={{ display: "flex", gap: 6 }}>
          <button
            onClick={() => setIsMuted(!isMuted)}
            title={isMuted ? "Micro coupé" : "Micro actif"}
            style={{
              padding: "6px 8px",
              borderRadius: 8,
              background: isMuted ? "rgba(255,71,87,0.15)" : T.panelAlt,
              border: `1px solid ${isMuted ? T.critical : T.border}`,
              color: isMuted ? T.critical : T.text,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
            }}
          >
            {isMuted ? <MicOff size={14} /> : <Mic size={14} />}
          </button>
          <button
            onClick={() => {
              const next = !speakerEnabled;
              setSpeakerEnabled(next);
              if (!next) {
                if ("speechSynthesis" in window) window.speechSynthesis.cancel();
                if (ttsAudioRef.current) {
                  try { ttsAudioRef.current.pause(); } catch (e) {}
                  ttsAudioRef.current = null;
                }
                setCurrentlySpeakingId(null);
              }
            }}
            title={speakerEnabled ? "Haut-parleur actif" : "Haut-parleur coupé"}
            style={{
              padding: "6px 8px",
              borderRadius: 8,
              background: !speakerEnabled ? "rgba(255,71,87,0.15)" : T.panelAlt,
              border: `1px solid ${!speakerEnabled ? T.critical : T.border}`,
              color: !speakerEnabled ? T.critical : T.text,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
            }}
          >
            {speakerEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
          </button>
        </div>
      </div>

      {/* CONTEXTE VÉHICULE & BOUTON BOUCLE IA */}
      <div style={{ margin: "12px 16px 0", display: "flex", gap: 8 }}>
        <button
          onClick={onLoadDemo}
          style={{
            flex: 1,
            padding: "9px 12px",
            background: T.panel,
            border: `1px solid ${diagnosis ? T.accent : T.border}`,
            borderRadius: 10,
            display: "flex",
            alignItems: "center",
            gap: 8,
            cursor: "pointer",
            color: T.text,
            fontSize: 12,
            textAlign: "left",
            transition: "all 0.2s ease",
          }}
        >
          <Gauge size={14} color={diagnosis ? T.accent : T.muted} />
          <span style={{ color: diagnosis ? T.text : T.muted, flex: 1, fontWeight: diagnosis ? 600 : 400 }} className="truncate">
            {diagnosis ? diagnosis.brandModelInfo : "Aucun véhicule chargé pour cette session"}
          </span>
          <span style={{ color: T.accent, fontSize: 11, display: "flex", alignItems: "center", gap: 2, flexShrink: 0 }}>
            {diagnosis ? "Changer" : "Charger démo"} <ChevronRight size={12} />
          </span>
        </button>

        <button
          onClick={() => {
            if (!activeLoopSessionId) {
              startDiagnosticSession();
            } else {
              setShowLoopOverlay(!showLoopOverlay);
            }
          }}
          style={{
            padding: "9px 12px",
            background: activeLoopSessionId ? "rgba(255,122,41,0.15)" : T.panel,
            border: `1px solid ${activeLoopSessionId ? T.accent : T.border}`,
            borderRadius: 10,
            display: "flex",
            alignItems: "center",
            gap: 6,
            cursor: "pointer",
            color: activeLoopSessionId ? T.accent : T.text,
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          <Wrench size={14} />
          <span>{activeLoopSessionId ? (showLoopOverlay ? "Masquer Boucle" : "Panneau guidé") : "Lancer diagnostic guidé"}</span>
        </button>
      </div>

      {/* PANNEAU DE BORD INTÉGRÉ : BOUCLE DE DIAGNOSTIC AUTO-QUESTIONNANTE */}
      {showLoopOverlay && (
        <div
          style={{
            margin: "10px 16px 0",
            padding: "14px",
            background: T.panelAlt,
            border: `1px solid ${T.accent}`,
            borderRadius: 14,
            display: "flex",
            flexDirection: "column",
            gap: 12,
            boxShadow: "0 10px 25px -5px rgba(0,0,0,0.5)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Activity size={16} color={T.accent} />
              <span style={{ fontSize: 13, fontWeight: 700, color: T.text }}>
                Diagnostic Interactif Pas-à-Pas
              </span>
              {activeLoopState && (
                <span
                  style={{
                    fontSize: 10,
                    padding: "2px 6px",
                    borderRadius: 4,
                    background: "rgba(255,122,41,0.2)",
                    color: T.accent,
                    fontWeight: 700,
                  }}
                >
                  Tour #{activeLoopState.tour_actuel || 1}
                </span>
              )}
            </div>
            <button
              onClick={() => setShowLoopOverlay(false)}
              style={{ background: "transparent", border: "none", color: T.muted, cursor: "pointer" }}
            >
              <X size={16} />
            </button>
          </div>

          {/* Phase de progression */}
          {activeTurnResponse && (
            <div style={{ background: T.panel, padding: "8px 12px", borderRadius: 8, fontSize: 11 }}>
              <div style={{ color: T.accent, fontWeight: 600, marginBottom: 2 }}>
                Phase : {LOOP_PHASE_LABELS[activeTurnResponse.phase] || "Élimination rapide"}
              </div>
              <div style={{ color: T.text, fontWeight: 500 }}>
                {activeTurnResponse.next_question}
              </div>
            </div>
          )}

          {/* Protocole de test physique conseillé */}
          {activeTurnResponse?.test_protocole && (
            <div style={{ background: "rgba(62,213,152,0.08)", border: `1px solid ${T.confirm}`, padding: "10px", borderRadius: 8, display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: T.confirm, marginBottom: 2 }}>
                🛠️ Protocole de test immédiat :
              </div>
              {activeTurnResponse.test_protocole.outil && (
                <div style={{ fontSize: 12, color: T.text }}>
                  Outil : <strong>{activeTurnResponse.test_protocole.outil}</strong>
                </div>
              )}
              {activeTurnResponse.test_protocole.emplacement_exact && (
                <div style={{ fontSize: 12, color: T.text }}>
                  Emplacement : {activeTurnResponse.test_protocole.emplacement_exact}
                </div>
              )}
              {(activeTurnResponse.test_protocole.etat_vehicule || activeTurnResponse.test_protocole.etat_thermique) && (
                <div style={{ fontSize: 11, color: T.muted }}>
                  Conditions : {[
                    activeTurnResponse.test_protocole.etat_vehicule && ETAT_VEHICULE_LABELS[activeTurnResponse.test_protocole.etat_vehicule],
                    activeTurnResponse.test_protocole.etat_thermique && (activeTurnResponse.test_protocole.etat_thermique === "froid" ? "moteur froid" : "moteur chaud"),
                  ].filter(Boolean).join(", ")}
                </div>
              )}
              {activeTurnResponse.test_protocole.valeur_reference_normale && (
                <div style={{ fontSize: 11, color: T.muted, marginTop: 2 }}>
                  Valeur cible : <strong style={{ color: T.text }}>{activeTurnResponse.test_protocole.valeur_reference_normale}</strong>
                </div>
              )}
              {activeTurnResponse.test_protocole.alerte_securite && (
                <div style={{ fontSize: 11, color: "#f87171", marginTop: 2, fontWeight: 600 }}>
                  ⚠️ {activeTurnResponse.test_protocole.alerte_securite}
                </div>
              )}
            </div>
          )}

          {/* Chemin Scanner Grounded (recherche web) */}
          {activeTurnResponse?.groundedMenuPath && (
            <div style={{ fontSize: 11, background: T.panel, padding: "6px 10px", borderRadius: 6, color: T.muted }}>
              📟 Scanner : <span style={{ color: T.accent, fontWeight: 600 }}>{activeTurnResponse.groundedMenuPath}</span>
            </div>
          )}

          {/* Hypothèses & Niveaux de confiance */}
          {activeLoopState?.hypotheses && activeLoopState.hypotheses.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: T.muted, textTransform: "uppercase" }}>
                Hypothèses courantes & Confiance :
              </div>
              {activeLoopState.hypotheses.map((h, i) => (
                <div key={i} style={{ background: T.panel, padding: "8px 10px", borderRadius: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 4 }}>
                    <span style={{ fontWeight: 600, color: T.text }}>{h.cause}</span>
                    <span style={{ fontWeight: 700, color: h.confiance >= 70 ? T.confirm : T.accent }}>
                      {h.confiance}%
                    </span>
                  </div>
                  <div style={{ width: "100%", height: 4, background: T.border, borderRadius: 2, overflow: "hidden" }}>
                    <div
                      style={{
                        width: `${h.confiance}%`,
                        height: "100%",
                        background: h.confiance >= 70 ? T.confirm : T.accent,
                        transition: "width 0.4s ease",
                      }}
                    />
                  </div>
                  <div style={{ fontSize: 10, color: T.muted, marginTop: 4 }}>
                    {h.lien_avec_dtc}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Action : Bouton Post-Réparation */}
          <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
            <button
              onClick={() => activeLoopSessionId && confirmerReparation(activeLoopSessionId)}
              disabled={isLoopLoading}
              style={{
                flex: 1,
                padding: "8px",
                background: "rgba(62,213,152,0.15)",
                border: `1px solid ${T.confirm}`,
                color: T.confirm,
                borderRadius: 8,
                fontSize: 11,
                fontWeight: 700,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
              }}
            >
              <FileCheck2 size={14} /> Valider la Réparation
            </button>
            <button
              onClick={() => {
                const testVal = prompt("Entrez le résultat de test physique (ex: Pression rail 350 bar) :");
                if (testVal && activeLoopSessionId) {
                  submitReponse(activeLoopSessionId, activeLoopState?.tour_actuel || 1, testVal);
                }
              }}
              disabled={isLoopLoading}
              style={{
                padding: "8px 12px",
                background: T.panel,
                border: `1px solid ${T.border}`,
                color: T.text,
                borderRadius: 8,
                fontSize: 11,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Répondre
            </button>
          </div>
        </div>
      )}

      {/* ZONE CENTRALE — Orbe Vocal Duplex */}
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          padding: "20px 24px",
          minHeight: 280,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            fontSize: 11,
            fontFamily: "'Barlow Condensed', sans-serif",
            letterSpacing: 1,
            color: callState === "live" ? T.confirm : T.muted,
            fontWeight: 700,
          }}
        >
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: "50%",
              background: callState === "live" ? T.confirm : T.border,
              animation: callState === "live" ? "dotBlink 1.4s infinite" : "none",
            }}
          />
          {liveProvider === "deepseek" ? "MODE TEXTE SECOURS" : "DUPLEX TEMPS RÉEL"}
          {callState === "live" ? ` · ${liveProvider === "qwen" ? "QWEN" : liveProvider === "gemini" ? "GEMINI" : "DEEPSEEK"} ACTIF` : ""}
          {callState === "connecting" ? " · CONNEXION…" : ""}
        </div>

        {qwenPilot && (
          <div style={{ width: "100%", maxWidth: 340, color: T.text, fontSize: 12 }}>
            <label htmlFor="live-provider">Moteur vocal (pilote administrateur)</label>
            <select id="live-provider" value={voiceMode} disabled={callState !== "idle"}
              onChange={e => { setVoiceMode(e.target.value as "gemini" | "auto" | "qwen"); setQwenConsent(false); }}
              style={{ width: "100%", marginTop: 4, padding: 8, background: T.panel, color: T.text, border: `1px solid ${T.border}`, borderRadius: 8 }}>
              <option value="gemini">Gemini Live (habituel)</option>
              <option value="auto">Auto : Gemini → Qwen</option>
              <option value="qwen">Qwen prioritaire → Gemini</option>
            </select>
            {voiceMode !== "gemini" && (
              <label style={{ display: "block", marginTop: 8, lineHeight: 1.4 }}>
                <input type="checkbox" checked={qwenConsent} disabled={callState !== "idle"} onChange={e => setQwenConsent(e.target.checked)} />{" "}
                J’autorise l’envoi de ma voix, du contexte véhicule chargé et des JPEG joints à Alibaba Cloud (Singapour) ou Gemini selon le moteur actif. En cas de bascule, je répète la dernière question. Pilote Qwen vocal sans outils HP-Web ni chat texte.
              </label>
            )}
          </div>
        )}
        {/* Bouton Orbe Central */}
        <button
          onClick={callState === "idle" ? startLiveCallSession : stopLiveCallSession}
          style={{
            width: 140,
            height: 140,
            borderRadius: "50%",
            border: `3px solid ${callState === "live" ? T.confirm : T.accent}`,
            background: callState === "live" ? "rgba(62,213,152,0.08)" : T.panel,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            cursor: "pointer",
            color: T.text,
            transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
            animation:
              callState === "connecting"
                ? "pulseRing 1.1s infinite"
                : callState === "live"
                ? "pulseRingLive 1.8s infinite"
                : "none",
          }}
        >
          {callState === "live" ? (
            <div style={{ display: "flex", gap: 3, alignItems: "center", height: 30 }}>
              <span style={{ width: 3, background: T.confirm, borderRadius: 2, animation: "bar1 0.9s infinite" }} />
              <span style={{ width: 3, background: T.confirm, borderRadius: 2, animation: "bar2 0.8s infinite" }} />
              <span style={{ width: 3, background: T.confirm, borderRadius: 2, animation: "bar3 1s infinite" }} />
              <span style={{ width: 3, background: T.confirm, borderRadius: 2, animation: "bar4 0.75s infinite" }} />
            </div>
          ) : callState === "connecting" ? (
            <Radio size={32} color={T.accent} />
          ) : (
            <Phone size={32} color={T.accent} />
          )}
          <span style={{ fontSize: 11, color: T.muted, fontWeight: 600 }}>
            {callState === "idle" && "Démarrer"}
            {callState === "connecting" && "Connexion…"}
            {callState === "live" && formatTime(elapsed)}
          </span>
        </button>

        <div style={{ fontSize: 13, color: T.muted, textAlign: "center", maxWidth: 280, lineHeight: 1.4 }}>
          {callState === "idle" &&
            "Appuyez pour parler avec DiagAssist en direct pendant votre intervention."}
          {callState === "connecting" && "Établissement de la connexion vocale…"}
          {callState === "live" && "En écoute — vous pouvez aussi joindre une photo ou vidéo à tout moment."}
        </div>

        {callState === "live" && (
          <button
            onClick={stopLiveCallSession}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              background: "transparent",
              border: `1px solid ${T.critical}`,
              color: T.critical,
              borderRadius: 20,
              padding: "7px 16px",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            <PhoneOff size={13} /> Terminer l'appel
          </button>
        )}
      </div>

      {/* PIÈCES AFFICHÉES PAR L'AGENT LIVE */}
      {livePartCards.length > 0 && (
        <div style={{ padding: "0 16px 10px", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ color: T.confirm, fontSize: 10, fontWeight: 700 }}>🔧 PIÈCES</span>
            <button
              onClick={() => setLivePartCards([])}
              style={{ background: "transparent", border: "none", color: T.muted, fontSize: 12, cursor: "pointer" }}
              aria-label="Masquer les pièces"
            >
              ✕
            </button>
          </div>
          {livePartCards.map((c, i) => {
            const dispo = c.availability === "disponible" ? "Disponible" : c.availability === "sur_commande" ? "Sur commande" : "En rupture";
            const wa = `https://wa.me/2250707312797?text=${encodeURIComponent(`Bonjour, je souhaite commander : ${c.name}`)}`;
            return (
              <div key={c.slug || i} style={{ display: "flex", gap: 10, padding: 10, borderRadius: 10, background: T.panel, border: `1px solid ${T.border}` }}>
                {c.photo ? (
                  <img src={c.photo} alt={c.name} style={{ width: 84, height: 84, objectFit: "contain", borderRadius: 8, background: "#fff", flexShrink: 0 }} />
                ) : (
                  <div style={{ width: 84, height: 84, borderRadius: 8, background: T.border, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, flexShrink: 0 }}>🔧</div>
                )}
                <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0, flex: 1 }}>
                  <div style={{ color: T.text, fontSize: 13, fontWeight: 700 }}>{c.name}</div>
                  <div style={{ color: T.confirm, fontSize: 12, fontWeight: 700 }}>
                    {c.priceFcfa ? `${c.priceFcfa.toLocaleString("fr-FR")} F CFA` : "Prix sur demande"} · {dispo}
                  </div>
                  {c.compatibility && <div style={{ color: T.muted, fontSize: 11 }}>{c.compatibility}</div>}
                  {c.warranty && <div style={{ color: T.muted, fontSize: 11 }}>Garantie : {c.warranty}</div>}
                  <a href={wa} target="_blank" rel="noopener noreferrer" style={{ color: T.confirm, fontSize: 11, fontWeight: 700, textDecoration: "underline" }}>
                    Commander / contacter le 0707312797
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* HISTORIQUE DE DIALOGUE AVEC LECTURE VOCALE */}
      <div style={{ padding: "0 16px 10px", maxHeight: 180, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
        {liveTranscript && (
          <div
            style={{
              fontSize: 11,
              padding: "8px 12px",
              borderRadius: 10,
              background: "rgba(62,213,152,0.08)",
              border: `1px solid ${T.confirm}`,
              color: T.text,
              whiteSpace: "pre-wrap",
              fontFamily: "'IBM Plex Mono', monospace",
            }}
          >
            <div style={{ color: T.confirm, fontSize: 10, fontWeight: 700, marginBottom: 4 }}>
              🎙️ TRANSCRIPTION DIRECTE DUPLEX
            </div>
            {liveTranscript}
          </div>
        )}

        {liveWhatsappUrl && (
          <a
            href={liveWhatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setLiveWhatsappUrl(null)}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              fontSize: 12,
              fontWeight: 700,
              padding: "10px 14px",
              borderRadius: 10,
              background: T.confirm,
              color: "#04140d",
              textDecoration: "none",
            }}
          >
            <MessageSquare size={14} />
            Envoyer le récapitulatif par WhatsApp
          </a>
        )}

        {chatHistory.slice(-4).map((msg) => (
          <div
            key={msg.id}
            style={{
              fontSize: 11,
              padding: "8px 12px",
              borderRadius: 10,
              background: msg.role === "user" ? T.panelAlt : "rgba(255,122,41,0.08)",
              border: `1px solid ${msg.role === "user" ? T.border : "rgba(255,122,41,0.2)"}`,
              color: T.text,
              alignSelf: msg.role === "user" ? "flex-end" : "flex-start",
              maxWidth: "92%",
              position: "relative",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "between", gap: 6, marginBottom: 3 }}>
              <strong style={{ color: msg.role === "user" ? T.muted : T.accent, fontSize: 10 }}>
                {msg.role === "user" ? "Mécanicien" : assistantName}
              </strong>

              {/* Bouton Écouter individuel pour chaque réponse */}
              {msg.role === "model" && (
                <button
                  type="button"
                  disabled={callState !== "idle"}
                  onClick={() => { if (callState === "idle") speakText(msg.text, msg.id); }}
                  title="Écouter la réponse de DiagAssist"
                  style={{
                    marginLeft: "auto",
                    background: currentlySpeakingId === msg.id ? T.accent : T.panel,
                    color: currentlySpeakingId === msg.id ? "#fff" : T.accent,
                    border: `1px solid ${T.accent}`,
                    borderRadius: 6,
                    padding: "2px 6px",
                    fontSize: 9,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 3,
                  }}
                >
                  <Volume2 size={11} />
                  {currentlySpeakingId === msg.id ? "Lecture…" : "Écouter"}
                </button>
              )}
            </div>
            <div>{msg.text}</div>
          </div>
        ))}
        <div ref={chatEndRef} />
      </div>

      {/* TOAST */}
      {toast && (
        <div
          className="cap-in"
          style={{
            margin: "0 16px 8px",
            background: T.panelAlt,
            border: `1px solid ${T.accent}`,
            borderRadius: 10,
            padding: "8px 12px",
            fontSize: 12,
            display: "flex",
            alignItems: "center",
            gap: 8,
            boxShadow: "0 10px 25px -5px rgba(0,0,0,0.5)",
          }}
        >
          <Sparkles size={14} color={T.accent} style={{ flexShrink: 0 }} />
          <span>{toast}</span>
        </div>
      )}

      {/* BANDE DES CAPTURES */}
      {captures.length > 0 && (
        <div style={{ display: "flex", gap: 8, padding: "0 16px 8px", overflowX: "auto" }}>
          {captures.map((c) => (
            <div
              key={c.id}
              className="cap-in"
              style={{
                position: "relative",
                width: 56,
                height: 56,
                borderRadius: 10,
                overflow: "hidden",
                border: `1px solid ${T.border}`,
                background: T.panelAlt,
                flexShrink: 0,
              }}
            >
              {c.kind === "image" ? (
                <img src={c.url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              ) : (
                <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <VideoIcon size={18} color={T.muted} />
                </div>
              )}
              <div
                style={{
                  position: "absolute",
                  bottom: 2,
                  right: 2,
                  width: 16,
                  height: 16,
                  borderRadius: "50%",
                  background: "rgba(0,0,0,0.7)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {c.status === "ok" ? (
                  <CheckCircle2 size={11} color={T.confirm} />
                ) : c.status === "erreur" ? (
                  <span aria-label="Échec de transmission" style={{color: "#ff8080"}}>!</span>
                ) : (
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      border: `2px solid ${T.accent}`,
                      borderTopColor: "transparent",
                    }}
                  />
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ENVOI DE MESSAGE TEXTE */}

      <form onSubmit={handleTextSubmit} style={{ padding: "0 12px 8px", display: "flex", gap: 6 }}>
        <input
          type="text"
          value={liveInputText}
          onChange={(e) => setLiveInputText(e.target.value)}
          placeholder="Posez une question à DiagAssist en direct..."
          disabled={isSendingChat}
          style={{
            flex: 1,
            background: T.panel,
            border: `1px solid ${T.border}`,
            borderRadius: 10,
            padding: "8px 12px",
            color: T.text,
            fontSize: 12,
            outline: "none",
          }}
        />
        <button
          type="submit"
          disabled={!liveInputText.trim() || isSendingChat}
          style={{
            background: T.accent,
            color: "#fff",
            border: "none",
            borderRadius: 10,
            padding: "0 12px",
            cursor: "pointer",
            opacity: !liveInputText.trim() || isSendingChat ? 0.5 : 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Send size={14} />
        </button>
      </form>

      {/* DOCK DE CAPTURE MEDIAS */}
      <div
        style={{
          padding: 12,
          borderTop: `1px solid ${T.border}`,
          background: T.panel,
          display: "flex",
          gap: 10,
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,video/*,audio/*,application/pdf"
          multiple
          style={{ display: "none" }}
          onChange={(e) => {
            if (e.target.files?.length) handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: "none" }}
          onChange={(e) => {
            if (e.target.files?.length) handleFiles(e.target.files);
            e.target.value = "";
          }}
        />

        <button
          className="attach-glow"
          onClick={() => fileInputRef.current?.click()}
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            padding: "11px 0",
            borderRadius: 12,
            border: `1px solid ${T.accent}`,
            background: "transparent",
            color: T.accent,
            fontSize: 13,
            fontWeight: 500,
            cursor: "pointer",
          }}
        >
          <Paperclip size={16} /> Fichier
        </button>

        <button
          onClick={() => cameraInputRef.current?.click()}
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            padding: "11px 0",
            borderRadius: 12,
            border: `1px solid ${T.border}`,
            background: T.panelAlt,
            color: T.text,
            fontSize: 12,
            fontWeight: 500,
            cursor: "pointer",
          }}
        >
          <Camera size={15} /> Caméra live
        </button>
      </div>

      {/* NAV INFÉRIEURE */}
      <div
        style={{
          display: "flex",
          borderTop: `1px solid ${T.border}`,
          background: T.bg,
        }}
      >
        {[
          { id: "diagnose" as const, label: "Atelier", icon: Gauge },
          { id: "live" as const, label: "Live", icon: Radio },
          { id: "prices" as const, label: "Offres", icon: Sparkles },
        ].map((tab) => {
          const isActive = tab.id === "live";
          return (
            <button
              key={tab.label}
              onClick={() => setActiveTab(tab.id)}
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 3,
                padding: "10px 0",
                color: isActive ? T.accent : T.muted,
                fontSize: 11,
                background: "transparent",
                border: "none",
                cursor: "pointer",
                fontWeight: isActive ? 600 : 400,
              }}
            >
              <tab.icon size={16} />
              {tab.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
