import { useState, useEffect } from "react";
import { 
  Sparkles, ShieldCheck, AlertTriangle, Coins, HelpCircle, FileText,
  Settings, MessageSquare, Gauge, Info, ChevronRight, RefreshCw, Layers, Lock, Database, Radio, Wrench, Chrome,
  Sun, Moon, Monitor, Users, ShoppingBag, LifeBuoy, Car
} from "lucide-react";

import { TabletAssistPanel, type GuideRequest } from "./components/TabletAssistPanel";
import DiagnosticForm from "./components/DiagnosticForm";
import DiagnosisResultView from "./components/DiagnosisResultView";
import DiagnosticChat from "./components/DiagnosticChat";
import VehicleVinCard from "./components/VehicleVinCard";
import SubscriptionPanel from "./components/SubscriptionPanel";
import BannerDisplay from "./components/BannerDisplay";
import IntegratedVoiceController from "./components/IntegratedVoiceController";
import PhoneAuth from "./components/PhoneAuth";
import LandingPage from "./components/LandingPage";
import InstallPrompt from "./components/InstallPrompt";
import VisualRepairAssistant from "./components/VisualRepairAssistant";
import LiveMediaAssistant from "./components/LiveMediaAssistant";
import DiagAssistLiveScreen from "./components/DiagAssistLiveScreen";
import AutoQuestioningLoop from "./components/AutoQuestioningLoop";
import ScreeningV2Panel from "./components/ScreeningV2Panel";
import ClientAssistance, { AssistancePrefill } from "./components/assistance/ClientAssistance";
import MechanicSpace from "./components/assistance/MechanicSpace";
import MechanicDirectory from "./components/MechanicDirectory";
import { ModeSelect, readUserMode, saveUserMode, UserMode } from "./components/assistance/UserMode";

import { Diagnosis, ApiUsage, ChatMessage, SubscriptionPlan } from "./types";
import CreditsHost from "./components/credits/CreditsHost";
import CreditsCounter from "./components/credits/CreditsCounter";
import { openCredits, creditsChanged, isCreditsExhausted } from "./components/credits/creditsBus";

const demoDiagnosis: Diagnosis = {
  brandModelInfo: "Ford C-Max 2018 (2.0 TDCi)",
  dtcCodesDetected: [
    { code: "C112A:77-8B", description: "Actionneur de frein de stationnement électrique désengagé" },
    { code: "C2006:07-8B", description: "Moteur de l'actionneur de frein de stationnement gauche" }
  ],
  severity: "Critique",
  severityDescription: "Le frein de stationnement électrique ne s'enclenche pas. Risque d'accident si le véhicule est garé en pente sans vitesse enclenchée.",
  probableCauses: [
    "Câblage de l'actionneur gauche endommagé ou corrodé",
    "Moteur électrique de l'actionneur gauche HS (engrenage en plastique cassé)",
    "Étrier de frein arrière gauche grippé"
  ],
  immediateRecommendations: [
    "Enclencher une vitesse (1ère ou marche arrière) lors du stationnement pour sécuriser le véhicule",
    "Éviter de stationner sur des pentes raides",
    "Inspecter visuellement la prise électrique de l'actionneur arrière gauche"
  ],
  repairGuideSteps: [
    {
      stepNumber: 1,
      title: "Vérification électrique du connecteur",
      description: "Mettre le véhicule sur chandelles à l'arrière. Débrancher la prise électrique de l'actionneur gauche. Inspecter les broches pour détecter des traces d'oxydation ou d'humidité. Nettoyer avec un nettoyant contact électronique.",
      estimatedTime: "20 min"
    },
    {
      stepNumber: 2,
      title: "Test d'alimentation du moteur d'actionneur",
      description: "À l'aide d'un multimètre, mesurer la tension aux bornes du connecteur lors de l'activation du bouton de frein à main. Vous devriez obtenir une impulsion de 12V.",
      estimatedTime: "15 min"
    },
    {
      stepNumber: 3,
      title: "Démontage et inspection de l'actionneur",
      description: "Dévisser les deux vis Torx T30 de l'actionneur électrique de l'étrier. Déposer l'actionneur. Inspecter l'engrenage interne. Si les dents en plastique sont usées ou cassées (bruit de patinage), remplacer l'actionneur.",
      estimatedTime: "30 min"
    }
  ],
  estimatedCosts: {
    partsMin: 29500,
    partsMax: 65000,
    laborMin: 15000,
    laborMax: 30000,
    currency: "F CFA"
  },
  explanationText: "Le système de frein de stationnement électrique (EPB) détecte une absence de résistance ou un défaut électrique sur l'actionneur arrière gauche. Les engrenages internes en plastique de ces boîtiers ont tendance à s'user et à patiner avec le temps, ce qui génère un bruit caractéristique et empêche le serrage du frein."
};

const generalDiagnosis: Diagnosis = {
  brandModelInfo: "Diagnostic Général de l'Atelier",
  dtcCodesDetected: [],
  severity: "Moyen",
  severityDescription: "Assistance technique globale pour l'atelier.",
  probableCauses: ["Posez vos questions de mécanique générale directement à DiagAssist."],
  immediateRecommendations: ["Utilisez le micro ou le clavier pour démarrer."],
  repairGuideSteps: [],
  estimatedCosts: {
    partsMin: 0,
    partsMax: 0,
    laborMin: 0,
    laborMax: 0,
    currency: "F CFA"
  },
  explanationText: "Mode conversationnel libre actif. Je suis à votre service pour vous guider sur n'importe quel code défaut ou symptôme de panne mécanique."
};

interface AdminLogEntry {
  id: string;
  timestamp: Date;
  action: string;
  model: string;
  promptTokens: number;
  candidatesTokens: number;
  totalTokens: number;
  costUSD: number;
  gps?: { latitude: number; longitude: number; accuracy?: number } | null;
}

export default function App() {
  // Page d'accueil publique (vitrine) affichée avant l'écran de connexion — pour le référencement
  // et la présentation du produit aux visiteurs qui n'ont pas encore de compte.
  const [showLandingPage, setShowLandingPage] = useState(true);

  // Type de profil : uniquement "mechanic" (professionnel) pour le moment — le profil
  // "owner" (propriétaire de véhicule) est temporairement désactivé côté produit.
  const [accountType] = useState<"mechanic" | "owner">("mechanic");

  // Mode choisi par l'utilisateur sur cet appareil : automobiliste ("driver") ou mécanicien.
  const [userMode, setUserMode] = useState<UserMode | null>(() => readUserMode());
  const chooseMode = (m: UserMode) => {
    saveUserMode(m);
    setUserMode(m);
    setActiveTab(m === "driver" ? "assistance" : "diagnose");
    window.scrollTo({ top: 0 });
  };

  // Connectivity monitoring state
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    // Initial check
    setIsOnline(navigator.onLine);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Theme State: "system" | "dark" | "light"
  const [theme, setTheme] = useState<"system" | "dark" | "light">(() => {
    return (localStorage.getItem("theme_preference") as "system" | "dark" | "light") || "system";
  });
  const [effectiveTheme, setEffectiveTheme] = useState<"dark" | "light">("dark");

  useEffect(() => {
    const applyTheme = () => {
      let active: "dark" | "light";
      if (theme === "system") {
        active = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
      } else {
        active = theme;
      }
      setEffectiveTheme(active);
      if (active === "light") {
        document.documentElement.classList.add("light");
        document.documentElement.classList.remove("dark");
      } else {
        document.documentElement.classList.add("dark");
        document.documentElement.classList.remove("light");
      }
    };

    applyTheme();

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => {
      if (theme === "system") {
        applyTheme();
      }
    };

    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener("change", handleChange);
    } else {
      mediaQuery.addListener(handleChange);
    }

    return () => {
      if (mediaQuery.removeEventListener) {
        mediaQuery.removeEventListener("change", handleChange);
      } else {
        mediaQuery.removeListener(handleChange);
      }
    };
  }, [theme]);

  const handleThemeChange = (newTheme: "system" | "dark" | "light") => {
    setTheme(newTheme);
    localStorage.setItem("theme_preference", newTheme);
  };

  // Firebase Phone Auth State
  const [loggedInUser, setLoggedInUser] = useState<string | null>(() => {
    return localStorage.getItem("auth_user_phone");
  });

  const logout = async () => {
    try {
      const token = localStorage.getItem("auth_session_token");
      if (token) {
        const response = await fetch("/api/auth/logout", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
        if (!response.ok && response.status !== 401) throw new Error("Déconnexion impossible");
      }
      localStorage.removeItem("auth_user_phone");
      localStorage.removeItem("auth_session_token");
      setLoggedInUser(null);
    } catch { alert("Déconnexion impossible pour le moment. Vérifiez votre connexion et réessayez."); }
  };

  // Nom de l'assistant personnalisé (DiagAssist par défaut)
  const [assistantName, setAssistantName] = useState<string>(() => {
    return localStorage.getItem("assistant_name") || "DiagAssist";
  });

  // Sync assistant name from localStorage
  useEffect(() => {
    const handleStorageChange = () => {
      setAssistantName(localStorage.getItem("assistant_name") || "DiagAssist");
    };
    window.addEventListener("storage", handleStorageChange);
    const interval = setInterval(handleStorageChange, 1000);
    return () => {
      window.removeEventListener("storage", handleStorageChange);
      clearInterval(interval);
    };
  }, []);

  // Navigation tabs
  const [activeTab, setActiveTab] = useState<"diagnose" | "live" | "prices" | "admin" | "mechanics" | "parts" | "screening" | "assistance" | "depannage" | "hpweb">(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      if (q.get("assistance") && q.get("payment") === "return") return "assistance"; // retour de paiement Jèko
      // Lien direct : /?tab=live | depannage | prices | assistance | screening | diagnose
      const tab = q.get("tab");
      if (tab === "depannage" && readUserMode() === "driver") return "assistance";
      if (tab && ["diagnose", "live", "prices", "screening", "assistance", "depannage", "hpweb"].includes(tab)) {
        return tab as "diagnose" | "live" | "prices" | "screening" | "assistance" | "depannage" | "hpweb";
      }
    } catch { /* ignoré */ }
    return readUserMode() === "driver" ? "assistance" : "diagnose";
  });
  // Assistance automobile : pré-remplissage depuis un diagnostic IA (jamais transmis sans consentement)
  const [assistancePrefill, setAssistancePrefill] = useState<AssistancePrefill | null>(null);
  const [lastDiagInput, setLastDiagInput] = useState<{
    vehicleBrand: string; vehicleModel: string; vehicleYear: string; vehicleEngine: string; textDescription: string;
  } | null>(null);

  const [activeResultTab, setActiveResultTab] = useState<"report" | "chat" | "visual">("report");
  const [showMobileUserMenu, setShowMobileUserMenu] = useState(false);

  // Shared state to coordinate real-time live vocal session across components to prevent audio conflicts
  const [isLiveActive, setIsLiveActive] = useState(false);

  // Subscription plan states (Free 24h trial by default, linked to user session)
  const [currentPlan, setCurrentPlan] = useState<SubscriptionPlan>(() => {
    const user = localStorage.getItem("auth_user_phone");
    if (user) {
      return (localStorage.getItem(`plan_${user}`) as SubscriptionPlan) || "free_trial";
    }
    return "free_trial";
  });

  const [remainingTimeText, setRemainingTimeText] = useState<string>("");
  // Échéance réelle du forfait, fournie par le serveur (source de vérité — voir /api/user/status)
  const [planExpiresAt, setPlanExpiresAt] = useState<number | null>(null);
  // Compte administrateur ou non — l'onglet Admin n'est visible que si true (renvoyé par le serveur)
  const [showTabletPilot, setShowTabletPilot] = useState(false);
  const [verifiedRole, setVerifiedRole] = useState<{ phone: string; token: string; admin: boolean }>();
  const activeToken = loggedInUser ? localStorage.getItem("auth_session_token") : null;
  const roleKnown = !!activeToken && verifiedRole?.phone === loggedInUser && verifiedRole?.token === activeToken;
  const isAdminAccount = roleKnown && verifiedRole.admin;
  const hpWebBlocked = activeTab === "hpweb" && roleKnown && !isAdminAccount;
  // Automobiliste : n'affiche que l'assistance (l'admin garde tous ses accès)
  const isDriver = userMode === "driver" && !isAdminAccount;
  // Changement de mode depuis le profil / menu compte
  const modeSwitch = (
    <button
      onClick={() => {
        setShowMobileUserMenu(false);
        chooseMode(userMode === "driver" ? "mechanic" : "driver");
      }}
      className="w-full inline-flex items-center justify-center gap-2 py-2.5 min-h-[44px] bg-slate-900 hover:bg-slate-800 text-slate-200 border border-white/[0.1] rounded-lg text-xs font-bold transition cursor-pointer"
    >
      <Car className="w-4 h-4" />
      {userMode === "driver" ? "Passer en mode mécanicien" : "Passer en mode automobiliste"}
    </button>
  );

  // Plan changer helper that records activation time (usage interne : expiration du plan, etc.)
  const handlePlanChange = async (plan: SubscriptionPlan) => {
    setCurrentPlan(plan);
    if (loggedInUser) {
      localStorage.setItem(`plan_${loggedInUser}`, plan);
      localStorage.setItem(`plan_activation_time_${loggedInUser}`, Date.now().toString());
    }
  };

  // Envoie une demande d'activation de forfait après paiement Wave.
  // L'activation réelle est faite manuellement côté serveur (admin) après vérification du paiement,
  // et sera reflétée au prochain rafraîchissement du statut de session (/api/user/status).
  const handleRequestActivation = async (plan: SubscriptionPlan, amount: number) => {
    const token = localStorage.getItem("auth_session_token");
    if (!token) return;
    try {
      await fetch("/api/user/request-plan", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ plan, amount })
      });
    } catch (err) {
      console.error("Erreur lors de l'envoi de la demande d'activation:", err);
    }
  };

  // Load and Save the subscription plan dynamically when user changes
  useEffect(() => {
    if (loggedInUser) {
      const savedPlan = localStorage.getItem(`plan_${loggedInUser}`);
      if (savedPlan) {
        setCurrentPlan(savedPlan as SubscriptionPlan);
      } else {
        setCurrentPlan("free_trial");
        localStorage.setItem(`plan_${loggedInUser}`, "free_trial");
        localStorage.setItem(`plan_activation_time_${loggedInUser}`, Date.now().toString());
      }
    }
  }, [loggedInUser]);

  useEffect(() => {
    if (loggedInUser && currentPlan) {
      localStorage.setItem(`plan_${loggedInUser}`, currentPlan);
    }
  }, [currentPlan, loggedInUser]);

  // Les comptes gratuits fonctionnent désormais avec des diagnostics gratuits puis des packs (voir CreditsHost) :
  // plus de redirection forcée vers les abonnements.

  // Un automobiliste reste toujours sur l'assistance (aucun écran professionnel).
  useEffect(() => {
    if (activeTab === "hpweb" && !roleKnown) return;
    if (hpWebBlocked) { setActiveTab(isDriver ? "assistance" : "diagnose"); return; }
    if (isDriver && activeTab !== "assistance" && activeTab !== "diagnose") setActiveTab("assistance");
  }, [isDriver, activeTab, roleKnown, hpWebBlocked]);

  // Load and Save user status from server as source of truth.
  // BUG CORRIGÉ : avant, ce statut n'était récupéré qu'une seule fois à la connexion.
  // Résultat : après une activation manuelle de forfait par l'admin, l'utilisateur déjà connecté
  // ne voyait jamais son nouveau forfait tant qu'il ne se déconnectait/reconnectait pas.
  // Désormais on resynchronise périodiquement pendant toute la session.
  useEffect(() => {
    if (!loggedInUser) return;

    let disposed = false;
    const syncStatus = () => {
      const token = localStorage.getItem("auth_session_token");
      if (!token) return;
      fetch("/api/user/status", {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      })
      .then(res => {
        if (disposed || token !== localStorage.getItem("auth_session_token")) return;
        if (res.status === 401) {
          // Session invalidée : soit expirée, soit déconnectée par une nouvelle connexion
          // sur un autre appareil (règle de session unique pour les comptes non-admin).
          setLoggedInUser(null);
          localStorage.removeItem("auth_user_phone");
          localStorage.removeItem("auth_session_token");
          alert("Votre session a été fermée : votre compte vient d'être utilisé sur un autre appareil. Reconnectez-vous si besoin.");
          throw new Error("Session invalide ou expirée.");
        }
        return res.json();
      })
      .then(data => {
        if (!disposed && token === localStorage.getItem("auth_session_token") && data?.success) {
          setCurrentPlan(data.plan);
          localStorage.setItem(`plan_${loggedInUser}`, data.plan);
          setPlanExpiresAt(typeof data.expiresAt === "number" ? data.expiresAt : null);
          setVerifiedRole({ phone: loggedInUser, token, admin: data.isAdmin === true });
        }
      })
      .catch(err => {
        console.warn("Échec de synchronisation du statut avec le serveur:", err.message);
      });
    };

    syncStatus();
    const statusInterval = setInterval(syncStatus, 60 * 1000); // resynchronise toutes les 60s
    return () => { disposed = true; clearInterval(statusInterval); };
  }, [loggedInUser]);

  // Signale la position au serveur pour le tableau de bord admin : position précise (GPS
  // navigateur, avec consentement) si possible, sinon repli sur une estimation par IP côté
  // serveur (précision ville) pour ne jamais laisser un client sans position du tout.
  useEffect(() => {
    if (!loggedInUser) return;
    const token = localStorage.getItem("auth_session_token");
    if (!token) return;

    const reportIpFallback = () => {
      fetch("/api/user/report-location-ip", {
        method: "POST",
        headers: { "Authorization": `Bearer ${token}` },
      }).catch(() => {});
    };

    if (!navigator.geolocation) {
      reportIpFallback();
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        fetch("/api/user/report-location", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`,
          },
          body: JSON.stringify({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy,
          }),
        }).catch(() => {});
      },
      () => {
        // L'utilisateur a refusé ou le GPS a échoué : on retombe sur l'estimation IP plutôt
        // que de n'avoir aucune position pour ce client dans le tableau de bord admin.
        reportIpFallback();
      },
      { timeout: 15000, enableHighAccuracy: true, maximumAge: 60000 }
    );
  }, [loggedInUser]);

  // Affichage du compte à rebours du forfait, basé sur l'échéance RÉELLE renvoyée par le serveur.
  // BUG CORRIGÉ : avant, ce minuteur se basait sur une horloge stockée en localStorage, propre à
  // chaque navigateur/appareil — elle pouvait être remise à zéro en vidant le cache, et surtout
  // le client lui-même décidait quand rétrograder le forfait ("free_expired"), ce qui pouvait
  // désynchroniser l'affichage de la réalité côté serveur. Le serveur est désormais seul juge.
  useEffect(() => {
    if (!loggedInUser) {
      setRemainingTimeText("");
      return;
    }

    const tick = () => {
      if (currentPlan === "free_expired" || !planExpiresAt) {
        setRemainingTimeText(currentPlan === "free_expired" ? "Expiré" : "");
        return;
      }

      const remainingMs = planExpiresAt - Date.now();

      if (remainingMs <= 0) {
        setRemainingTimeText("Expiré");
      } else {
        const seconds = Math.floor((remainingMs / 1000) % 60);
        const minutes = Math.floor((remainingMs / (1000 * 60)) % 60);
        const hours = Math.floor((remainingMs / (1000 * 60 * 60)) % 24);
        const days = Math.floor(remainingMs / (1000 * 60 * 60 * 24));

        let text = "";
        if (days > 0) {
          text += `${days}j `;
        }
        text += `${hours.toString().padStart(2, "0")}h ${minutes.toString().padStart(2, "0")}m ${seconds.toString().padStart(2, "0")}s`;
        setRemainingTimeText(text);
      }
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [loggedInUser, currentPlan, planExpiresAt]);

  // Diagnosis states
  const [isLoading, setIsLoading] = useState(false);
  const [diagnosisResult, setDiagnosisResult] = useState<Diagnosis | null>(null);
  const [apiUsage, setApiUsage] = useState<ApiUsage | null>(null);

  // Chat follow-up states
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [isSendingChat, setIsSendingChat] = useState(false);

  // Session stats for live billing
  const [sessionCostUSD, setSessionCostUSD] = useState<number>(0);
  const [totalTokensUsed, setTotalTokensUsed] = useState<number>(0);
  const [queriesCount, setQueriesCount] = useState<number>(0);

  // Live Audit Logs for Administrator Panel
  const [apiLogs, setApiLogs] = useState<AdminLogEntry[]>(() => {
    const saved = localStorage.getItem("admin_api_logs");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return parsed.map((log: any) => ({
          ...log,
          timestamp: new Date(log.timestamp)
        }));
      } catch (e) {
        console.error("Error loading admin api logs:", e);
      }
    }
    return [];
  });

  useEffect(() => {
    localStorage.setItem("admin_api_logs", JSON.stringify(apiLogs));
  }, [apiLogs]);

  const USD_TO_EUR = 0.92;

  // Trigger vehicle diagnosis request
  const requestMechanicFromDiagnosis = () => {
    if (!diagnosisResult) return;
    const d = diagnosisResult;
    const summary = [
      `Véhicule : ${d.brandModelInfo}`,
      "Pistes à vérifier (analyse automatique, non confirmée) :",
      ...d.probableCauses.slice(0, 5).map((c) => `- ${c}`),
    ].join("\n");
    setAssistancePrefill({
      vehicle: lastDiagInput
        ? { brand: lastDiagInput.vehicleBrand, model: lastDiagInput.vehicleModel, year: lastDiagInput.vehicleYear, engine: lastDiagInput.vehicleEngine }
        : undefined,
      symptoms: lastDiagInput?.textDescription?.slice(0, 300),
      faultCodes: d.dtcCodesDetected.map((c) => c.code),
      summary,
    });
    setActiveTab("assistance");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleDiagnose = async (formData: {
    vehicleBrand: string;
    vehicleModel: string;
    vehicleYear: string;
    vehicleEngine: string;
    textDescription: string;
    files: { data: string; mimeType: string }[];
    gps?: { latitude: number; longitude: number; accuracy?: number } | null;
  }) => {
    if (!navigator.onLine) {
      alert("Erreur de connexion : Vous êtes actuellement hors ligne. Veuillez rétablir votre connexion internet (Orange, MTN, Moov) avant de lancer un diagnostic.");
      return;
    }

    setIsLoading(true);
    setLastDiagInput(formData);
    setDiagnosisResult(null);
    setApiUsage(null);
    setChatHistory([]); // Clear prior chat logs for a new diagnosis

    try {
      const response = await fetch("/api/diagnose", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${localStorage.getItem("auth_session_token")}`
        },
        body: JSON.stringify({ ...formData, accountType }),
      });

      if (response.status === 401) {
        const data = await response.json().catch(() => ({}));
        alert(data.message || "Session invalide ou expirée. Veuillez vous reconnecter.");
        setLoggedInUser(null);
        localStorage.removeItem("auth_user_phone");
        localStorage.removeItem("auth_session_token");
        return;
      }

      if (isCreditsExhausted(response)) {
        openCredits({ exhausted: true });
        creditsChanged();
        return;
      }

      if (response.status === 403) {
        const data = await response.json().catch(() => ({}));
        alert(data.message || "Quota atteint pour votre forfait actuel.");
        setActiveTab("prices");
        return;
      }

      const data = await response.json();

      if (data.success) {
        setDiagnosisResult(data.diagnosis);
        setApiUsage(data.apiUsage);
        setActiveResultTab("report");

        // Auto-redirect to Vocal Live page and start live voice session
        setActiveTab("live");
        setIsLiveActive(true);

        // Pre-populate chatHistory with the required starter message
        const initialMsg = {
          id: "welcome-msg",
          role: "model" as const,
          text: "Bonjour, ici DiagAssist. Je suis là pour vous aider à réparer votre véhicule. Avec quel équipement de diagnostic (scanner) travaillez-vous actuellement afin que je puisse vous guider précisément dans les tests d'action ?",
          timestamp: new Date()
        };
        setChatHistory([initialMsg]);

        // Increment session billing trackers
        setSessionCostUSD((prev) => prev + data.apiUsage.estimatedCostUSD);
        setTotalTokensUsed((prev) => prev + data.apiUsage.totalTokens);
        setQueriesCount((prev) => prev + 1);

        // Record entry to admin live logs
        setApiLogs((prev) => [
          {
            id: Math.random().toString(36).substring(7),
            timestamp: new Date(),
            action: `Diagnostic Panne: ${formData.vehicleBrand} ${formData.vehicleModel}`,
            model: data.apiUsage.modelUsed || "Gemini 3.5 Flash",
            promptTokens: data.apiUsage.promptTokens,
            candidatesTokens: data.apiUsage.candidatesTokens,
            totalTokens: data.apiUsage.totalTokens,
            costUSD: data.apiUsage.estimatedCostUSD,
            gps: formData.gps || null,
          },
          ...prev,
        ]);
      } else {
        alert(data.message || "Impossible d'effectuer le diagnostic pour le moment.");
      }
    } catch (err: any) {
      console.error("Erreur d'appel API de diagnostic:", err);
      alert("Une erreur technique est survenue. Assurez-vous que le serveur tourne correctement.");
    } finally {
      creditsChanged();
      setIsLoading(false);
    }
  };

  // Trigger follow-up chat message
  const handleSendChatMessage = async (text: string, file?: string, mimeType?: string, fileName?: string) => {
    if (isSendingChat) return;

    if (!navigator.onLine) {
      alert("Erreur de connexion : Vous êtes actuellement hors ligne. Veuillez rétablir votre connexion internet pour pouvoir envoyer un message.");
      return;
    }

    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      role: "user",
      text,
      timestamp: new Date(),
      file,
      mimeType,
      fileName,
    };

    // Optimistically add user message to thread
    setChatHistory((prev) => [...prev, userMsg]);
    setIsSendingChat(true);

    try {
      // Map history to the compact payload format expected by backend, preserving files
      const compactHistory = chatHistory.map((h) => ({
        role: h.role,
        text: h.text,
        file: h.file,
        mimeType: h.mimeType,
        fileName: h.fileName,
      }));

      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${localStorage.getItem("auth_session_token")}`
        },
        body: JSON.stringify({
          message: text,
          history: compactHistory,
          diagnosticContext: diagnosisResult || generalDiagnosis,
          file,
          mimeType,
        }),
      });

      if (response.status === 401) {
        const data = await response.json().catch(() => ({}));
        alert(data.message || "Session invalide ou expirée. Veuillez vous reconnecter.");
        setLoggedInUser(null);
        localStorage.removeItem("auth_user_phone");
        localStorage.removeItem("auth_session_token");
        return;
      }

      if (isCreditsExhausted(response)) {
        openCredits({ exhausted: true });
        creditsChanged();
        return;
      }

      if (response.status === 403) {
        const data = await response.json().catch(() => ({}));
        alert(data.message || "Quota atteint pour votre forfait actuel.");
        setActiveTab("prices");
        return;
      }

      const data = await response.json();

      if (data.success) {
        const modelMsg: ChatMessage = {
          id: (Date.now() + 1).toString(),
          role: "model",
          text: data.reply,
          timestamp: new Date(),
          apiUsage: data.apiUsage,
          sources: data.sources,
        };

        setChatHistory((prev) => [...prev, modelMsg]);

        // Increment session billing trackers
        setSessionCostUSD((prev) => prev + data.apiUsage.estimatedCostUSD);
        setTotalTokensUsed((prev) => prev + data.apiUsage.totalTokens);
        setQueriesCount((prev) => prev + 1);

        // Record entry to admin live logs
        setApiLogs((prev) => [
          {
            id: Math.random().toString(36).substring(7),
            timestamp: new Date(),
            action: `Discussion Chat: "${text.length > 25 ? text.substring(0, 25) + "..." : text}"`,
            model: data.apiUsage.modelUsed || "Gemini 3.5 Flash",
            promptTokens: data.apiUsage.promptTokens,
            candidatesTokens: data.apiUsage.candidatesTokens,
            totalTokens: data.apiUsage.totalTokens,
            costUSD: data.apiUsage.estimatedCostUSD,
          },
          ...prev,
        ]);
      } else {
        alert(data.message || "Impossible d'obtenir une réponse de l'assistant.");
      }
    } catch (err) {
      console.error("Erreur d'appel API Chat:", err);
      alert("Erreur de connexion lors de la discussion.");
    } finally {
      setIsSendingChat(false);
    }
  };

  // Reset complete workspace session
  const resetWorkspace = () => {
    setDiagnosisResult(null);
    setApiUsage(null);
    setChatHistory([]);
  };

  return (
    <>
      {loggedInUser && <CreditsHost />}
      {!isOnline && (() => {
        // Sur l'assistance, le message parle de la demande (qui part au retour du réseau) et non des diagnostics IA.
        const onAssistance = isDriver || activeTab === "assistance" || activeTab === "depannage";
        return (
          <div role="status" className={`bg-red-600 text-[#ffffff] px-4 ${onAssistance ? "py-2.5" : "py-4 md:px-6"} flex items-center justify-between gap-3 sticky top-0 z-[100] shadow-xl border-b border-red-700 font-bold text-center justify-center flex-wrap md:flex-nowrap`}>
            <div className="flex items-center gap-3 justify-center w-full md:w-auto">
              <span className="p-1.5 bg-white/20 rounded-lg shrink-0">
                <AlertTriangle className="w-5 h-5 text-[#ffffff] animate-pulse" />
              </span>
              <span className="text-xs md:text-sm text-left">
                {onAssistance
                  ? "Pas de réseau : l'application continue de fonctionner, les mises à jour reprendront au retour du réseau."
                  : "Attention : Connexion réseau perdue. Certains diagnostics en temps réel, analyses audio/vidéo et l'assistant de chat intelligent ne fonctionneront pas hors ligne."}
              </span>
            </div>
            {!onAssistance && (
              <button
                onClick={() => setIsOnline(navigator.onLine)}
                className="bg-white/20 hover:bg-white/30 text-[#ffffff] text-[10px] md:text-xs px-3.5 py-2 rounded-xl font-black uppercase tracking-wider transition cursor-pointer flex items-center gap-1.5 shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5 animate-spin-slow" />
                Réessayer
              </button>
            )}
          </div>
        );
      })()}

      {/* Parcours : page d'accueil, puis connexion. Le choix de profil (mécanicien /
          propriétaire) est temporairement désactivé — l'app est mécanicien uniquement. */}
      {!loggedInUser && showLandingPage ? (
        <LandingPage onGetStarted={() => setShowLandingPage(false)} onRequestHelp={() => { chooseMode("driver"); setShowLandingPage(false); }} />
      ) : !loggedInUser ? (
        <PhoneAuth
          assistance={userMode === "driver"}
          onBack={() => setShowLandingPage(true)}
          onLoginSuccess={(phone) => {
            setLoggedInUser(phone);
            localStorage.setItem("auth_user_phone", phone);
          }}
        />
      ) : !userMode ? (
        <ModeSelect onChoose={chooseMode} />
      ) : (
        <div className="min-h-screen bg-slate-950 font-sans text-slate-100 workshop-grid pb-24 lg:pb-0 lg:flex lg:items-stretch">
          
          {/* DESKTOP SIDEBAR - Figma Pro styling */}
          <aside className="hidden lg:flex lg:flex-col lg:w-80 lg:shrink-0 bg-slate-900/95 border-r border-white/[0.08] min-h-screen sticky top-0 p-6 z-40 backdrop-blur-md justify-between select-none">
            
            <div className="space-y-8">
              {/* Sleek Logo Brand Header */}
              <div className="flex items-center gap-3.5">
                <div className="relative shrink-0">
                  <div className="w-11 h-11 rounded-xl flex items-center justify-center shadow-lg border border-white/10 relative overflow-hidden group bg-white">
                    <div className="absolute inset-0 bg-white/15 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                    <img src="/icon-logo-192.png" alt="DiagAssist" className="w-full h-full object-cover" />
                  </div>
                  <span className="absolute -bottom-0.5 -right-0.5 flex h-3 w-3 items-center justify-center">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </span>
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-base font-display font-black uppercase tracking-tight text-white leading-none">
                      {isDriver ? "Car Assist" : "DiagAssist"}
                    </span>
                    {!isDriver && (
                    <span className="scintillant-badge text-[8px] font-black px-1.5 py-0.5 rounded uppercase font-mono tracking-wider border">
                      PRO
                    </span>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500 mt-1 font-medium tracking-wide">
                    {isDriver ? "Aide en cas de panne" : "Assistant mécanique pro"}
                  </p>
                </div>
              </div>

              {/* Vertical Tab Navigation */}
              <nav className="space-y-2">
{!isDriver && (<>
                <button
                  onClick={() => {
                    setActiveTab("diagnose");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className={`w-full flex items-center justify-between px-4 py-3 text-xs font-bold uppercase tracking-wider rounded-xl transition duration-150 cursor-pointer ${
                    activeTab === "diagnose"
                      ? "bg-red-600 text-white shadow-lg shadow-red-600/25 border border-white/10"
                      : "text-slate-400 hover:text-slate-100 hover:bg-white/[0.03]"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Gauge className="w-4.5 h-4.5" />
                    <span>Atelier</span>
                  </div>
                  {activeTab === "diagnose" && <div className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />}
                </button>

                {isAdminAccount && <button type="button" aria-current={activeTab === "hpweb" ? "page" : undefined}
                  onClick={() => { setActiveTab("hpweb"); window.scrollTo({ top: 0 }); }}
                  className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-xs font-bold uppercase ${activeTab === "hpweb" ? "bg-red-600 text-white" : "text-slate-400 hover:text-white"}`}>
                  <FileText className="h-4 w-4" /> HP-Web
                </button>}

                <button
                  onClick={() => {
                    setActiveTab("live");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className={`w-full flex items-center justify-between px-4 py-3 text-xs font-bold uppercase tracking-wider rounded-xl transition duration-150 cursor-pointer relative ${
                    activeTab === "live"
                      ? isLiveActive
                        ? "bg-emerald-600 text-white shadow-lg shadow-emerald-600/25 border border-white/10"
                        : "bg-red-600 text-white shadow-lg shadow-red-600/25 border border-white/10"
                      : isLiveActive
                        ? "text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 hover:bg-emerald-500/20"
                        : "text-slate-400 hover:text-slate-100 hover:bg-white/[0.03]"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Radio className={`w-4.5 h-4.5 ${isLiveActive ? "text-emerald-400 animate-pulse" : activeTab === "live" ? "text-white animate-pulse" : "text-emerald-400 animate-pulse"}`} />
                    <span className={isLiveActive ? "text-emerald-300 font-black animate-pulse" : ""}>Vocal Live</span>
                  </div>
                  <span className="flex h-2 w-2 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </span>
                </button>
</>)}

                {accountType === "mechanic" && !isDriver && (
                  <button
                    onClick={() => {
                      setActiveTab("screening");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className={`w-full flex items-center justify-between px-4 py-3 text-xs font-bold uppercase tracking-wider rounded-xl transition duration-150 cursor-pointer ${
                      activeTab === "screening"
                        ? "bg-emerald-600 text-white shadow-lg shadow-emerald-600/25 border border-white/10"
                        : "text-slate-400 hover:text-slate-100 hover:bg-white/[0.03]"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Chrome className="w-4.5 h-4.5" />
                      <span>DiagAssist Scanner</span>
                    </div>
                    {activeTab === "screening" && <div className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />}
                  </button>
                )}

                <button
                  onClick={() => {
                    setActiveTab("assistance");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className={`w-full flex items-center justify-between px-4 py-3 text-xs font-bold uppercase tracking-wider rounded-xl transition duration-150 cursor-pointer ${
                    activeTab === "assistance" || activeTab === "depannage"
                      ? "bg-red-600 text-white shadow-lg shadow-red-600/25 border border-white/10"
                      : "text-slate-400 hover:text-slate-100 hover:bg-white/[0.03]"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <LifeBuoy className="w-4.5 h-4.5" />
                    <span>Assistance</span>
                  </div>
                  {(activeTab === "assistance" || activeTab === "depannage") && <div className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />}
                </button>

                {isDriver && (
                  <button
                    onClick={() => { setActiveTab("diagnose"); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                    className={`w-full flex items-center justify-between px-4 py-3 text-xs font-bold uppercase tracking-wider rounded-xl transition duration-150 cursor-pointer ${
                      activeTab === "diagnose"
                        ? "bg-red-600 text-white shadow-lg shadow-red-600/25 border border-white/10"
                        : "text-slate-400 hover:text-slate-100 hover:bg-white/[0.03]"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Gauge className="w-4.5 h-4.5" />
                      <span>Diagnostic</span>
                    </div>
                    {activeTab === "diagnose" && <div className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />}
                  </button>
                )}

{!isDriver && (<>
                <button
                  onClick={() => {
                    setActiveTab("prices");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className={`w-full flex items-center justify-between px-4 py-3 text-xs font-bold uppercase tracking-wider rounded-xl transition duration-150 cursor-pointer ${
                    activeTab === "prices"
                      ? "bg-red-600 text-white shadow-lg shadow-red-600/25 border border-white/10"
                      : "text-slate-400 hover:text-slate-100 hover:bg-white/[0.03]"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {isAdminAccount ? <Users className="w-4.5 h-4.5" /> : <Coins className="w-4.5 h-4.5" />}
                    <span>{isAdminAccount ? "Gestion Clients" : "Abonnements"}</span>
                  </div>
                  {activeTab === "prices" && <div className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />}
                </button>

                {/* Boutique DiagAssist — lien externe avec badge clignotant */}
                <a
                  href="/boutique"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-between px-4 py-3 text-xs font-bold uppercase tracking-wider rounded-xl transition duration-150 cursor-pointer bg-red-600/10 border border-red-500/30 text-red-400 hover:bg-red-600/20 hover:text-red-300 group"
                >
                  <div className="flex items-center gap-3">
                    <ShoppingBag className="w-4.5 h-4.5 text-red-400 group-hover:animate-bounce" />
                    <span>Boutique</span>
                  </div>
                  <span className="flex h-2 w-2 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500"></span>
                  </span>
                </a>
</>)}
              </nav>
            </div>

            {/* Bottom User Area */}
            <div className="space-y-4 pt-6 border-t border-white/[0.06]">
              {/* Theme Selection Box */}
              <div className="bg-slate-950/80 border border-white/[0.05] rounded-xl p-2.5 space-y-2">
                <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 font-mono uppercase tracking-wider">
                  <span className="flex items-center gap-1.5">
                    {effectiveTheme === "dark" ? <Moon className="w-3.5 h-3.5 text-amber-400" /> : <Sun className="w-3.5 h-3.5 text-amber-500" />}
                    Thème Atelier
                  </span>
                  <span className="text-[9px] text-slate-500 font-bold">
                    {theme === "system" ? "Mode System" : theme === "dark" ? "Mode Nuit" : "Mode Jour"}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1 bg-slate-900/90 p-1 rounded-lg border border-white/[0.06]">
                  <button
                    onClick={() => handleThemeChange("system")}
                    title="Automatique selon les préférences système"
                    className={`py-1.5 rounded-md text-[10px] font-extrabold flex items-center justify-center gap-1 transition cursor-pointer ${
                      theme === "system"
                        ? "bg-red-600 text-white shadow-sm"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <Monitor className="w-3 h-3" />
                    <span>Auto</span>
                  </button>
                  <button
                    onClick={() => handleThemeChange("dark")}
                    title="Mode Sombre (Atelier Nuit)"
                    className={`py-1.5 rounded-md text-[10px] font-extrabold flex items-center justify-center gap-1 transition cursor-pointer ${
                      theme === "dark"
                        ? "bg-red-600 text-white shadow-sm"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <Moon className="w-3 h-3" />
                    <span>Nuit</span>
                  </button>
                  <button
                    onClick={() => handleThemeChange("light")}
                    title="Mode Clair (Anti-éblouissement/Jour)"
                    className={`py-1.5 rounded-md text-[10px] font-extrabold flex items-center justify-center gap-1 transition cursor-pointer ${
                      theme === "light"
                        ? "bg-red-600 text-white shadow-sm"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <Sun className="w-3 h-3" />
                    <span>Jour</span>
                  </button>
                </div>
              </div>

              {/* Countdown Plan Indicator */}
              {loggedInUser && !isDriver && (currentPlan === "free_trial" || currentPlan === "free_expired") && <CreditsCounter />}
              {loggedInUser && !isDriver && currentPlan !== "free_trial" && currentPlan !== "free_expired" && (
                <div className="bg-slate-950/80 border border-white/[0.05] rounded-xl p-3 text-xs space-y-1">
                  <span className="text-slate-500 text-[9px] block uppercase tracking-wider font-extrabold font-mono">
                    {currentPlan === "payg_active" && "Pass 24h Actif :"}
                    {currentPlan === "lite" && "Formule LITE :"}
                    {currentPlan === "premium" && "Formule PREMIUM :"}
                  </span>
                  <span className="text-amber-400 font-bold block text-xs">
                    ⏱️ {remainingTimeText || "Calcul..."}
                  </span>
                </div>
              )}

              {/* Logged User Info and Logout */}
              <div className="bg-slate-950/80 border border-white/[0.05] rounded-xl p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
                    <span className="text-[10px] text-slate-400 font-semibold font-mono tracking-wider truncate max-w-[140px]" title={loggedInUser || ""}>
                      {loggedInUser || "Visiteur"}
                    </span>
                  </div>
                  <span className="text-[8px] bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 font-mono font-extrabold px-1 py-0.5 rounded shrink-0">
                    FIREBASE
                  </span>
                </div>
                
                {modeSwitch}

                <button
                  onClick={async () => {
                    if (confirm("Voulez-vous vraiment vous déconnecter de votre compte DiagAssist ?")) {
                      await logout();
                    }
                  }}
                  className="w-full text-center py-1.5 bg-red-600/10 hover:bg-red-600/20 text-red-500 hover:text-red-400 border border-red-500/20 rounded-lg text-[10px] font-black uppercase tracking-wider transition"
                >
                  Déconnexion
                </button>
              </div>
            </div>
          </aside>

          {/* MOBILE NAVIGATION BAR (Sticky/Compact Top Header) */}
          <header className="lg:hidden flex items-center justify-between px-4 py-3.5 bg-slate-950/90 backdrop-blur-md border-b border-white/[0.08] sticky top-0 z-40 select-none">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg flex items-center justify-center shadow-lg border border-white/10 bg-white overflow-hidden">
                <img src="/icon-logo-192.png" alt="DiagAssist" className="w-full h-full object-cover" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-display font-black uppercase tracking-tight text-white leading-none">
                    {isDriver ? "Car Assist" : "DiagAssist"}
                  </span>
                  {!isDriver && (
                  <span className="scintillant-badge text-[8px] font-black px-1.5 py-0.5 rounded uppercase font-mono tracking-widest border">
                    PRO
                  </span>
                  )}
                </div>
                <p className="text-[9px] text-slate-500">{isDriver ? "Aide en cas de panne" : "Multimédia Auto"}</p>
              </div>
            </div>

            {/* Micro Controls & Account Trigger */}
            <div className="flex items-center gap-2 relative">
              <button
                onClick={() => handleThemeChange(effectiveTheme === "dark" ? "light" : "dark")}
                title={`Thème actuel : ${effectiveTheme === 'dark' ? 'Sombre' : 'Clair'}. Cliquer pour basculer.`}
                className="p-2 bg-slate-900 border border-white/[0.08] rounded-xl hover:border-blue-500/20 active:scale-95 transition text-slate-300"
              >
                {effectiveTheme === "dark" ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-indigo-500" />}
              </button>

              <button 
                onClick={() => setShowMobileUserMenu(!showMobileUserMenu)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 border border-white/[0.08] rounded-xl hover:border-blue-500/20 active:scale-95 transition text-[10px] font-bold text-slate-300"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                <span>Compte</span>
              </button>

              {showMobileUserMenu && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowMobileUserMenu(false)} />
                  <div className="absolute right-0 top-11 w-64 bg-slate-900 border border-white/[0.1] rounded-2xl p-4 shadow-2xl z-50 animate-fade-in space-y-4">
                    <div className="space-y-1">
                      <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest block font-mono">Compte Firebase :</span>
                      <strong className="text-xs text-emerald-400 block font-mono">{loggedInUser}</strong>
                    </div>

                    {/* Theme Selector inside Mobile Menu */}
                    <div className="space-y-2 border-t border-white/[0.05] pt-3">
                      <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest block font-mono">
                        Thème Atelier :
                      </span>
                      <div className="grid grid-cols-3 gap-1 bg-slate-950 p-1 rounded-lg border border-white/[0.06]">
                        <button
                          onClick={() => handleThemeChange("system")}
                          className={`py-1 rounded text-[10px] font-extrabold flex items-center justify-center gap-1 transition ${
                            theme === "system" ? "bg-red-600 text-white" : "text-slate-400"
                          }`}
                        >
                          <Monitor className="w-3 h-3" />
                          <span>Auto</span>
                        </button>
                        <button
                          onClick={() => handleThemeChange("dark")}
                          className={`py-1 rounded text-[10px] font-extrabold flex items-center justify-center gap-1 transition ${
                            theme === "dark" ? "bg-red-600 text-white" : "text-slate-400"
                          }`}
                        >
                          <Moon className="w-3 h-3" />
                          <span>Nuit</span>
                        </button>
                        <button
                          onClick={() => handleThemeChange("light")}
                          className={`py-1 rounded text-[10px] font-extrabold flex items-center justify-center gap-1 transition ${
                            theme === "light" ? "bg-red-600 text-white" : "text-slate-400"
                          }`}
                        >
                          <Sun className="w-3 h-3" />
                          <span>Jour</span>
                        </button>
                      </div>
                    </div>

                    {!isDriver && (currentPlan === "free_trial" || currentPlan === "free_expired") && (
                      <div className="border-t border-white/[0.05] pt-3"><CreditsCounter compact /></div>
                    )}
                    {!isDriver && currentPlan !== "free_trial" && currentPlan !== "free_expired" && (
                    <div className="space-y-1 border-t border-white/[0.05] pt-3">
                      <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest block font-mono">
                        {currentPlan === "payg_active" && "Pass 24h Actif :"}
                        {currentPlan === "lite" && "Formule LITE :"}
                        {currentPlan === "premium" && "Formule PREMIUM :"}
                      </span>
                      <strong className="text-amber-400 font-bold text-xs block font-mono">
                        ⏱️ {remainingTimeText || "Calcul..."}
                      </strong>
                    </div>
                    )}

                    {modeSwitch}

                    <button 
                      onClick={async () => {
                        setShowMobileUserMenu(false);
                        if (confirm("Voulez-vous vraiment vous déconnecter de votre compte DiagAssist ?")) {
                          await logout();
                        }
                      }}
                      className="w-full text-center py-2 bg-red-600/10 hover:bg-red-600/20 text-red-500 hover:text-red-400 border border-red-500/20 rounded-xl text-xs font-black uppercase tracking-wider transition"
                    >
                      Déconnexion
                    </button>
                  </div>
                </>
              )}
            </div>
          </header>

          {/* FLOATING MOBILE & TABLET BOTTOM NAVIGATION DOCK - Figma Pro style */}
          <nav className="lg:hidden fixed bottom-4 left-4 right-4 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-md z-50 bg-slate-900/95 backdrop-blur-lg border border-white/[0.1] rounded-2xl p-1.5 flex items-center justify-around shadow-[0_12px_40px_rgba(0,0,0,0.85)] select-none">
{!isDriver && (<>
            <button
              onClick={() => {
                setActiveTab("diagnose");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className={`flex-1 flex flex-col items-center justify-center gap-1 py-1.5 px-2 min-h-[48px] rounded-xl transition duration-150 cursor-pointer ${
                activeTab === "diagnose"
                  ? "bg-slate-950 text-red-500 border border-white/[0.04]"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Gauge className="w-5 h-5" />
              <span className="text-[9px] font-black uppercase tracking-wider">Atelier</span>
            </button>

            <button
              onClick={() => {
                setActiveTab("live");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className={`flex-1 flex flex-col items-center justify-center gap-1 py-1.5 px-2 min-h-[48px] rounded-xl transition duration-150 cursor-pointer relative ${
                activeTab === "live"
                  ? isLiveActive
                    ? "bg-slate-950 text-emerald-400 border border-emerald-500/20"
                    : "bg-slate-950 text-red-500 border border-white/[0.04]"
                  : isLiveActive
                    ? "text-emerald-400 bg-emerald-500/5 animate-pulse"
                    : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Radio className={`w-5 h-5 ${activeTab === "live" || isLiveActive ? "animate-pulse" : ""}`} />
              <span className="text-[9px] font-black uppercase tracking-wider">Live</span>
              <span className="absolute top-1 right-4 flex h-1.5 w-1.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500"></span>
              </span>
            </button>
</>)}

            {accountType === "mechanic" && !isDriver && (
              <button
                onClick={() => {
                  setActiveTab("screening");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className={`flex-1 flex flex-col items-center justify-center gap-1 py-1.5 px-2 min-h-[48px] rounded-xl transition duration-150 cursor-pointer ${
                  activeTab === "screening"
                    ? "bg-slate-950 text-emerald-400 border border-emerald-500/20"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Chrome className="w-5 h-5" />
                <span className="text-[9px] font-black uppercase tracking-wider">Scanner</span>
              </button>
            )}

            <button
              onClick={() => {
                setActiveTab("assistance");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className={`flex-1 flex flex-col items-center justify-center gap-1 py-1.5 px-2 min-h-[48px] rounded-xl transition duration-150 cursor-pointer ${
                activeTab === "assistance" || activeTab === "depannage"
                  ? "bg-slate-950 text-red-500 border border-white/[0.04]"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <LifeBuoy className="w-5 h-5" />
              <span className="text-[9px] font-black uppercase tracking-wider">Assistance</span>
            </button>

            {isDriver && (
              <button
                onClick={() => { setActiveTab("diagnose"); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                className={`flex-1 flex flex-col items-center justify-center gap-1 py-1.5 px-2 min-h-[48px] rounded-xl transition duration-150 cursor-pointer ${
                  activeTab === "diagnose"
                    ? "bg-slate-950 text-red-500 border border-white/[0.04]"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Gauge className="w-5 h-5" />
                <span className="text-[9px] font-black uppercase tracking-wider">Diagnostic</span>
              </button>
            )}

{!isDriver && (<>
            <button
              onClick={() => {
                setActiveTab("prices");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className={`flex-1 flex flex-col items-center justify-center gap-1 py-1.5 px-2 min-h-[48px] rounded-xl transition duration-150 cursor-pointer ${
                activeTab === "prices"
                  ? "bg-slate-950 text-red-500 border border-white/[0.04]"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {isAdminAccount ? <Users className="w-5 h-5" /> : <Coins className="w-5 h-5" />}
              <span className="text-[9px] font-black uppercase tracking-wider">{isAdminAccount ? "Clients" : "Offres"}</span>
            </button>

            {/* Boutique mobile */}
            <a
              href="/boutique"
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 flex flex-col items-center justify-center gap-1 py-1.5 px-2 min-h-[48px] rounded-xl transition duration-150 cursor-pointer text-red-400 relative"
            >
              <ShoppingBag className="w-5 h-5 animate-pulse" />
              <span className="text-[9px] font-black uppercase tracking-wider">Boutique</span>
              <span className="absolute top-1 right-3 flex h-1.5 w-1.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-red-500"></span>
              </span>
            </a>
</>)}
            {isDriver && (
              <button
                onClick={() => setShowMobileUserMenu(true)}
                className="flex-1 flex flex-col items-center justify-center gap-1 py-1.5 px-2 min-h-[48px] rounded-xl transition duration-150 cursor-pointer text-slate-400 hover:text-slate-200"
              >
                <Users className="w-5 h-5" />
                <span className="text-[9px] font-black uppercase tracking-wider">Mon compte</span>
              </button>
            )}
          </nav>

          {/* MAIN CONTAINER PANEL */}
          <div className="flex-1 flex flex-col lg:pl-0">
            {/* Main Workspace Layout Wrapper */}
            <main className="w-full max-w-7xl mx-auto px-4 md:px-6 lg:px-8 py-6 lg:py-10">
            {/* Bannières / images flottantes définies par l'admin */}
            <BannerDisplay />

            {isAdminAccount && activeTab === "diagnose" && <div className="mb-5 space-y-2"><button type="button"
              onClick={() => { setActiveTab("hpweb"); window.scrollTo({ top: 0 }); }}
              className="flex w-full items-center justify-between gap-3 rounded-2xl border border-red-500/40 bg-slate-950 px-4 py-4 text-left text-white">
              <span><span className="block font-bold">Ouvrir HP-Web</span><span className="block text-sm text-slate-300">Schémas, procédures et données techniques</span></span>
              <ChevronRight aria-hidden="true" />
            </button><a href="/?tab=hpweb" target="_blank" rel="noopener noreferrer" className="inline-block px-1 text-sm text-red-300 underline">Ouvrir HP-Web dans un écran à côté</a></div>}
            {isAdminAccount && activeTab === "diagnose" && <div className="mb-5 rounded-2xl border border-red-500/40 bg-slate-950 p-4 text-white">
              <button type="button" className="font-bold" onClick={()=>setShowTabletPilot(v=>!v)}>{showTabletPilot?"Fermer":"Ouvrir"} le contrôle tablette · pilote</button>
              {showTabletPilot && <div className="mt-4"><TabletAssistPanel domain="auto" askGuide={async (request:GuideRequest) => {
                const response = await fetch("/api/admin/tablet-guide", { method:"POST", headers:{ "Content-Type":"application/json", "Authorization":`Bearer ${activeToken}` }, body:JSON.stringify(request) });
                const data = await response.json().catch(()=>null);
                if (!response.ok || typeof data?.reply !== "string") throw new Error("Analyse indisponible");
                return data.reply;
              }}/></div>}
            </div>}
            {!isDriver && (activeTab === "diagnose" || activeTab === "live") && <VehicleVinCard />}
            {activeTab === "hpweb" && !roleKnown && <p role="status" className="text-sm text-slate-300">Vérification de la session…</p>}
            {isAdminAccount && (activeTab === "hpweb" || activeTab === "diagnose" || activeTab === "live") &&
              <div hidden={activeTab !== "hpweb"} className="space-y-5 pb-24 print:hidden">
                <header className="rounded-2xl border border-white/10 bg-slate-950 px-5 py-5 text-white">
                  <button type="button" onClick={() => { setActiveTab("diagnose"); window.scrollTo({ top: 0 }); }} className="mb-3 text-sm text-slate-300 underline">Retour à l’Atelier</button>
                  <h1 className="text-3xl font-black">HP-Web</h1>
                  <p className="mt-2 text-sm text-slate-300">Identifiez le véhicule et ouvrez sa documentation technique avec votre accès HP-Web. Le VIN est facultatif.</p>
                </header>
                <VehicleVinCard hpWebAccount={verifiedRole.phone} key={verifiedRole.phone} />
              </div>}

            {/* TAB 1: Diagnostic Workspace */}
            {(activeTab === "diagnose" || activeTab === "hpweb") && (
              <div className={activeTab === "hpweb" ? "hidden" : "grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"}>
                
                {/* Left side: Form Inputs */}
                <div className="lg:col-span-5 space-y-4 print:hidden">
              {/* Assistance automobile : accès direct pour un automobiliste en panne */}
              <div className="premium-glass-card border border-red-500/30 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center gap-3 shadow-xl">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-red-600/15 text-red-500 flex items-center justify-center shrink-0">
                    <LifeBuoy className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-black text-white">Besoin d'un mécanicien ?</div>
                    <div className="text-xs text-slate-400">Un professionnel près de vous peut venir sur place.</div>
                  </div>
                </div>
                <button
                  onClick={() => { setAssistancePrefill(null); setActiveTab("assistance"); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                  className="min-h-[48px] px-5 rounded-xl bg-red-600 hover:bg-red-700 text-[#ffffff] text-sm font-black shadow-lg shadow-red-600/20 transition cursor-pointer shrink-0"
                >
                  Je suis en panne
                </button>
              </div>
              {(currentPlan === "free_trial" || currentPlan === "free_expired") && <div className={isDriver ? "" : "lg:hidden"}><CreditsCounter /></div>}
              <DiagnosticForm onDiagnose={handleDiagnose} isLoading={isLoading} />
              
              {/* Optional Reset panel if results exist */}
              {diagnosisResult && (
                <div className="premium-glass-card border border-white/[0.05] rounded-2xl p-4 flex items-center justify-between text-xs animate-fade-in shadow-xl">
                  <div className="text-slate-400 font-bold">
                    Une autre panne à soumettre ?
                  </div>
                  <button
                    onClick={resetWorkspace}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-950/80 hover:bg-slate-900 border border-white/[0.08] hover:border-red-500/30 text-red-500 rounded-xl transition duration-150 font-black uppercase tracking-wider cursor-pointer text-[10px]"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Nouveau diagnostic
                  </button>
                </div>
              )}
            </div>

            {/* Right side: Diagnosis & Results View */}
            <div className="lg:col-span-7 space-y-4 print:col-span-12 print:w-full">
              
              {diagnosisResult ? (
                <>
                  {/* Vocal Live Promotion banner in Diagnostic Result */}
                  <div className="print:hidden bg-gradient-to-r from-red-950/20 to-slate-900 border border-red-500/20 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-md animate-fade-in">
                    <div className="flex items-center gap-2.5">
                      <span className="relative flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                      </span>
                      <div className="text-left">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[9px] font-mono text-emerald-400 uppercase font-black tracking-wider bg-emerald-950 px-1.5 py-0.5 rounded">LIVE CONNECTÉ</span>
                          <span className="text-xs font-bold text-white">Copilote Vocal Intelligent Disponible</span>
                        </div>
                        <p className="text-[10px] text-slate-400 mt-0.5">Parlez à DiagAssist en direct de cette panne, les mains libres dans l'atelier.</p>
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setActiveTab("live");
                        setIsLiveActive(true);
                      }}
                      className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white text-xs md:text-sm font-black uppercase tracking-wider px-6 py-3.5 rounded-2xl flex items-center justify-center gap-2 shadow-xl shadow-emerald-950/35 transition cursor-pointer shrink-0 border border-emerald-400/15"
                    >
                      <Radio className="w-4 h-4 animate-pulse text-white" />
                      Lancer l'Appel Live
                    </button>
                  </div>

                  {/* Results Toggle Navigation (Rapport vs Chat vs Visual Assistant) */}
                  <div className="bg-slate-950 border border-white/[0.08] rounded-3xl p-1.5 flex flex-wrap sm:flex-nowrap items-center gap-2 shadow-xl shrink-0 print:hidden">
                    <button
                      onClick={() => setActiveResultTab("report")}
                      className={`flex-1 flex items-center justify-center gap-2 py-3 text-xs md:text-sm font-black uppercase tracking-wider rounded-2xl transition duration-150 cursor-pointer ${
                        activeResultTab === "report"
                          ? "bg-slate-900 border border-white/[0.08] text-white"
                          : "text-slate-400 hover:text-slate-200 hover:bg-white/[0.02]"
                      }`}
                    >
                      <FileText className="w-4.5 h-4.5 text-red-500" />
                      <span>Rapport</span>
                    </button>
                    <button
                      onClick={() => setActiveResultTab("visual")}
                      className={`flex-1 flex items-center justify-center gap-2 py-3 text-xs md:text-sm font-black uppercase tracking-wider rounded-2xl transition duration-150 cursor-pointer ${
                        activeResultTab === "visual"
                          ? "bg-slate-900 border border-white/[0.08] text-white animate-pulse"
                          : "text-slate-400 hover:text-slate-200 hover:bg-white/[0.02]"
                      }`}
                    >
                      <Wrench className="w-4.5 h-4.5 text-red-500" />
                      <span>Assistant Visuel</span>
                    </button>
                    <button
                      onClick={() => setActiveResultTab("chat")}
                      className={`flex-1 flex items-center justify-center gap-2 py-3 text-xs md:text-sm font-black uppercase tracking-wider rounded-2xl transition duration-150 cursor-pointer ${
                        activeResultTab === "chat"
                          ? "bg-slate-900 border border-white/[0.08] text-white"
                          : "text-slate-400 hover:text-slate-200 hover:bg-white/[0.02]"
                      }`}
                    >
                      <MessageSquare className="w-4.5 h-4.5 text-red-500" />
                      <span>Discuter ({chatHistory.length})</span>
                    </button>
                    
                    {/* Reset Button to Add a New Diagnosis */}
                    <button
                      onClick={resetWorkspace}
                      className="flex items-center justify-center gap-2 py-3 px-4 text-xs md:text-sm font-black uppercase tracking-wider rounded-2xl transition duration-150 cursor-pointer bg-red-600 hover:bg-red-700 text-white shadow-lg shadow-red-600/20 border border-red-500/20"
                    >
                      <RefreshCw className="w-4 h-4 shrink-0" />
                      <span className="whitespace-nowrap">Nouveau</span>
                    </button>
                  </div>

                  {/* Render Tab Views */}
                  {activeResultTab === "report" ? (
                    <DiagnosisResultView 
                      diagnosis={diagnosisResult} 
                      apiUsage={apiUsage!} 
                      currentPlan={currentPlan}
                      onUpgradeClick={() => setActiveTab("prices")}
                      onRequestMechanic={requestMechanicFromDiagnosis}
                    />
                  ) : activeResultTab === "visual" ? (
                    <VisualRepairAssistant
                      diagnosis={diagnosisResult}
                      currentPlan={currentPlan}
                      onUpgradeClick={() => setActiveTab("prices")}
                    />
                  ) : (
                    <DiagnosticChat
                      diagnosis={diagnosisResult}
                      chatHistory={chatHistory}
                      onSendMessage={handleSendChatMessage}
                      isSending={isSendingChat}
                    />
                  )}
                </>
              ) : (
                /* Dynamic Empty State Workshop Graphic */
                <div className="premium-glass-card border border-white/[0.05] rounded-3xl p-8 text-center text-slate-100 shadow-2xl min-h-[500px] flex flex-col justify-center items-center relative overflow-hidden animate-fade-in">
                  <div className="absolute top-0 right-0 w-80 h-80 bg-blue-600/[0.02] rounded-full blur-3xl pointer-events-none"></div>
                  
                  {/* Visual Blueprint Engine Frame */}
                  <div className="w-24 h-24 bg-slate-950 border border-white/[0.05] rounded-3xl flex items-center justify-center mb-6 shadow-2xl relative">
                    <div className="absolute inset-0 bg-gradient-to-br from-blue-600/10 to-transparent opacity-50 rounded-3xl"></div>
                    <Layers className="w-10 h-10 text-slate-600 animate-pulse" />
                  </div>

                  <div className="max-w-md space-y-4">
                    <h2 className="text-xl font-display font-black text-white uppercase tracking-tight">
                      Aucun Diagnostic en Cours
                    </h2>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Saisissez les symptômes de votre véhicule à gauche. Vous pouvez taper, enregistrer du son, charger une vidéo, ou importer une photo de voyant de tableau de bord ou de codes OBD pour recevoir un plan de réparation professionnel instantané.
                    </p>

                    {/* Quick guidance steps */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-6 text-left">
                      <div className="bg-slate-950/60 p-3.5 rounded-2xl border border-white/[0.05]">
                        <span className="font-mono text-xs font-black text-blue-500 block mb-1">01.</span>
                        <span className="text-[11px] font-bold text-slate-300 block">Saisie</span>
                        <span className="text-[10px] text-slate-500 mt-0.5 block leading-normal">
                          Décrivez le problème mécanique rencontré.
                        </span>
                      </div>

                      <div className="bg-slate-950/60 p-3.5 rounded-2xl border border-white/[0.05]">
                        <span className="font-mono text-xs font-black text-sky-400 block mb-1">02.</span>
                        <span className="text-[11px] font-bold text-slate-300 block">Multimédia</span>
                        <span className="text-[10px] text-slate-500 mt-0.5 block leading-normal">
                          Joignez une photo, vidéo ou enregistrement audio.
                        </span>
                      </div>

                      <div className="bg-slate-950/60 p-3.5 rounded-2xl border border-white/[0.05]">
                        <span className="font-mono text-xs font-black text-emerald-400 block mb-1">03.</span>
                        <span className="text-[11px] font-bold text-slate-300 block">Résolution</span>
                        <span className="text-[10px] text-slate-500 mt-0.5 block leading-normal">
                          Suivez le guide pas-à-pas et le chiffrage.
                        </span>
                      </div>
                    </div>

                    {/* Interactive Live Demo Entry Button */}
                    <div className="pt-5 border-t border-white/[0.05] w-full">
                      <button
                        onClick={() => {
                          setDiagnosisResult(demoDiagnosis);
                          setApiUsage({
                            promptTokens: 1250,
                            candidatesTokens: 850,
                            totalTokens: 2100,
                            estimatedCostUSD: 0.05,
                            modelUsed: "gemini-2.5-flash"
                          });
                          setActiveResultTab("report");
                        }}
                        className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 text-white font-black text-xs uppercase tracking-wider rounded-xl transition duration-150 cursor-pointer shadow-lg shadow-red-600/20 hover:shadow-red-600/30 active:scale-[0.98] glow-btn border border-red-500/20"
                      >
                        <Sparkles className="w-4 h-4 fill-current text-white" />
                        <span>Lancer la Démo Live & Interactive en 1 Clic !</span>
                      </button>
                    </div>

                  </div>
                </div>
              )}

            </div>

          </div>
        )}

        {/* TAB: Assistance automobile (client) */}
        {activeTab === "assistance" && (
          <>
            <ClientAssistance
              prefill={assistancePrefill}
              onPrefillUsed={() => setAssistancePrefill(null)}
              onOpenMechanicSpace={isDriver ? undefined : () => setActiveTab("depannage")}
              driverMode={isDriver}
            />
            {/* Annuaire public des mécaniciens agréés (mise en avant en tête de liste) */}
            <div className="max-w-xl mx-auto px-4 pb-10">
              <MechanicDirectory />
            </div>
          </>
        )}

        {/* TAB: Espace dépannage (mécanicien) */}
        {activeTab === "depannage" && !isDriver && <MechanicSpace onBack={() => setActiveTab("assistance")} onUpgrade={() => setActiveTab("prices")} />}

        {/* TAB: DiagAssist Scanner — appairage tablette + coaching temps réel */}
        {activeTab === "screening" && accountType === "mechanic" && !isDriver && (
          <div className="max-w-5xl mx-auto space-y-6 animate-fade-in">
            <div>
              <div className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-400">DIAGASSIST SCANNER</div>
              <h1 className="text-2xl md:text-3xl font-black text-white mt-1">Scanner &amp; coaching technicien à distance</h1>
              <p className="text-sm text-slate-400 mt-2">Appairez la tablette du scanner, visualisez son écran, guidez les manipulations et gardez le diagnostic sous contrôle.</p>
            </div>
            <ScreeningV2Panel isPremium={currentPlan === "premium"} />
          </div>
        )}

        {/* TAB 2: Dedicated Immersive Vocal Live Page */}
        <div className={`max-w-xl mx-auto space-y-6 ${activeTab === "live" ? "block animate-fade-in" : "hidden"}`}>
          <DiagAssistLiveScreen 
            diagnosis={diagnosisResult}
            chatHistory={chatHistory}
            onSendMessage={handleSendChatMessage}
            isSendingChat={isSendingChat}
            assistantName={assistantName}
            isPremiumActive={currentPlan === "free_trial" || currentPlan === "premium" || currentPlan === "payg_active"}
            onUpgradeClick={() => setActiveTab("prices")}
            isLiveActive={isLiveActive}
            setIsLiveActive={setIsLiveActive}
            onLoadDemo={() => {
              setDiagnosisResult(demoDiagnosis);
              setApiUsage({
                promptTokens: 1250,
                candidatesTokens: 850,
                totalTokens: 2100,
                estimatedCostUSD: 0.05,
                modelUsed: "gemini-2.5-flash"
              });
              const initialMsg = {
                id: "welcome-msg",
                role: "model" as const,
                text: "Bonjour, ici DiagAssist. Je suis là pour vous aider à réparer votre véhicule. Avec quel équipement de diagnostic (scanner) travaillez-vous actuellement afin que je puisse vous guider précisément dans les tests d'action ?",
                timestamp: new Date()
              };
              setChatHistory([initialMsg]);
            }}
            setActiveTab={setActiveTab}
          />
        </div>

        {activeTab === "prices" && (
          <div className={isAdminAccount ? "max-w-6xl mx-auto space-y-8 animate-fade-in" : "max-w-3xl mx-auto space-y-8 animate-fade-in"}>
            {/* User Subscription Selection Panel (ou tableau de bord complet si admin) */}
            <SubscriptionPanel 
              currentPlan={currentPlan} 
              onPlanChange={handlePlanChange} 
              onActivatePayg={() => handlePlanChange("payg_active")}
              onRequestActivation={handleRequestActivation}
              isAdmin={isAdminAccount}
              isOwner={accountType === "owner"}
            />
          </div>
        )}

      </main>

      {/* Immersive technical footer */}
      <footer className="max-w-7xl mx-auto px-4 mt-32 lg:mt-16 mb-8 border-t border-slate-900 pt-6 text-center text-[11px] text-slate-600 flex flex-col sm:flex-row justify-between gap-4 w-full">
        <div>
          © 2026 <strong>DiagAssist V2 (Assistant mécanique pro)</strong>. Tous droits réservés.
        </div>
        <div className="flex items-center justify-center gap-4">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span> Service en ligne opérationnel
          </span>
          <span className="text-slate-700">|</span>
          <span>DiagAssist, assistant mécanique pro</span>
        </div>
      </footer>

          </div>
        </div>
      )}

      {/* Floating Active Live Session Pill Indicator */}
      {isLiveActive && activeTab !== "live" && (
        <div className="fixed bottom-24 lg:bottom-6 right-4 left-4 lg:left-auto lg:w-96 z-50 animate-bounce-slow bg-slate-900 border-2 border-emerald-500 text-white rounded-2xl p-3.5 shadow-[0_8px_32px_rgba(16,185,129,0.25)] flex items-center justify-between gap-3 backdrop-blur-md">
          <div className="flex items-center gap-3 overflow-hidden">
            <span className="relative flex h-3.5 w-3.5 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-500"></span>
            </span>
            <div className="text-left overflow-hidden">
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400 block font-mono">APPEL LIVE EN COURS</span>
              <span className="text-xs font-bold text-slate-100 truncate block">DiagAssist vous écoute à la voix...</span>
            </div>
          </div>
          <button
            onClick={() => setActiveTab("live")}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black uppercase tracking-wider rounded-lg transition duration-150 shrink-0 cursor-pointer shadow border border-emerald-400/20"
          >
            Rejoindre
          </button>
        </div>
      )}
      <InstallPrompt />
    </>
  );
}

