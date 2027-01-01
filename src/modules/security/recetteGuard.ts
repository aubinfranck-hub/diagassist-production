import crypto from "node:crypto";
import express, { type Express } from "express";
import rateLimit from "express-rate-limit";

const forbiddenSecret = /^(?:GEMINI_API_KEY(?:_.*)?|GOOGLE_(?:CLOUD_)?API_KEY|DEEPSEEK_API_KEY|OPENAI_API_KEY|QWEN_(?:LIVE_)?API_KEY|QWEN_LIVE_WORKSPACE_ID|TABLET_.*API_KEY|DASHSCOPE_API_KEY|ELEVENLABS_API_KEY|JEKO_.*|WAVE_.*(?:KEY|LINK)|TWILIO_.*|SMTP_.*|HP_?WEB_.*|AUTO_DATA_API_CODE|DEV_MASTER_OTP)$/i;

export function assertRecetteEnvironment(env: NodeJS.ProcessEnv): boolean {
  if (env.DIAGASSIST_RECETTE !== "1") return false;
  if (env.NODE_ENV !== "production") throw Error("Recette : NODE_ENV production obligatoire.");
  let db: URL;
  try { db = new URL(env.DATABASE_URL || "postgresql://invalid"); } catch { throw Error("Recette : base isolée interne obligatoire."); }
  if (!["postgresql:", "postgres:"].includes(db.protocol) || db.hostname !== "postgres-recette" ||
    db.port !== "5432" || db.username !== "diagassist_recette" || db.pathname !== "/diagassist_recette_202701" ||
    db.password.length < 24 || db.search || db.hash) throw Error("Recette : base isolée interne obligatoire.");
  let origin: URL;
  try { origin = new URL(env.APP_URL || "http://invalid"); } catch { throw Error("Recette : URL HTTPS dédiée obligatoire."); }
  if (origin.protocol !== "https:" || !/(?:^|[.\-])(recette|staging)(?:[.\-]|$)/i.test(origin.hostname) ||
    origin.username || origin.password || origin.search || origin.hash || origin.pathname !== "/") throw Error("Recette : URL HTTPS dédiée obligatoire.");
  if (env.ADMIN_SEED_PHONE !== "+2250000000123") throw Error("Recette : compte de test fictif obligatoire.");
  for (const key of ["RECETTE_ACCESS_PASSWORD", "ADMIN_SECRET", "ADMIN_SEED_PASSWORD"] as const) {
    if (!env[key] || env[key]!.length < 24) throw Error("Recette : un secret indépendant généré manque.");
  }
  const secrets = [db.password, env.RECETTE_ACCESS_PASSWORD, env.ADMIN_SECRET, env.ADMIN_SEED_PASSWORD];
  if (new Set(secrets).size !== secrets.length) throw Error("Recette : secrets distincts obligatoires.");
  if (Object.entries(env).some(([key, value]) => forbiddenSecret.test(key) && value?.trim()) ||
    (env.QWEN_LIVE_ENABLED && env.QWEN_LIVE_ENABLED !== "0") ||
    (env.PAIEMENT_MANUEL && env.PAIEMENT_MANUEL !== "0")) throw Error("Recette : les fournisseurs externes et paiements doivent être désactivés.");
  return true;
}
const safeEqual = (a: string, b: string) => crypto.timingSafeEqual(crypto.createHash("sha256").update(a).digest(), crypto.createHash("sha256").update(b).digest());
const cookieName = "__Host-diagassist-recette";
function cookieValue(expiry: number, secret: string): string {
  return expiry + "." + crypto.createHmac("sha256", secret).update(String(expiry)).digest("hex");
}
function authorized(raw: string, secret: string): boolean {
  const pair = raw.split(";").map(x => x.trim()).find(x => x.startsWith(cookieName + "="));
  const token = pair?.slice(cookieName.length + 1) || "";
  const expiry = Number(token.split(".")[0]);
  return Number.isSafeInteger(expiry) && expiry > Date.now() && expiry <= Date.now() + 8 * 3600_000 && safeEqual(token, cookieValue(expiry, secret));
}
const login = '<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex,nofollow"><title>DiagAssist — recette privée</title><main><h1>DiagAssist — recette privée</h1><p>Environnement de test. Données fictives uniquement. Paiements et IA externes désactivés. Ne suivez aucun lien de paiement externe.</p><form method="post" action="/recette-access"><label>Mot de passe de recette <input name="password" type="password" required autocomplete="current-password"></label><button>Entrer</button></form></main></html>';

export function registerRecetteGuard(app: Express, secret: string) {
  app.use((_req, res, next) => {
    res.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    res.set("Cache-Control", "no-store");
    next();
  });
  app.get("/robots.txt", (_req, res) => res.type("text/plain").send("User-agent: *\nDisallow: /\n"));
  app.post("/recette-access", rateLimit({windowMs: 15*60_000,limit: 10}), express.urlencoded({extended:false,limit:"2kb"}), (req,res) => {
    if (typeof req.body?.password !== "string" || !safeEqual(req.body.password, secret)) return res.status(401).type("html").send(login);
    const expiry = Date.now() + 8*3600_000;
    res.cookie(cookieName,cookieValue(expiry,secret),{secure:true,httpOnly:true,sameSite:"strict",path:"/",maxAge:8*3600_000});
    return res.redirect(303,"/");
  });
  app.use((req,res,next) => {
    if (req.method === "GET" && ["/api/health", "/api/ready"].includes(req.path)) return next();
    if (!authorized(req.headers.cookie || "",secret)) {
      if (req.path.startsWith("/api/")) return res.status(401).json({success:false,message:"Accès recette requis."});
      return res.status(401).type("html").send(login);
    }
    // Les appels IA/paiements ne sont jamais redirigés vers un fournisseur; même si une
    // configuration métier était modifiée dans la base de recette, cette barrière reste active.
    if (/^\/api\/(?:payments|manual-payments|diagnose|chat|tts|diagnostic\/loop|vehicle\/hp-web|tablet)(?:\/|$)/i.test(req.path) ||
      (/^\/api\//.test(req.path) && /(?:^|\/)(?:pay|payments|payment|checkout|payout|reverse|webhook)(?:\/|$)/i.test(req.path) && req.method !== "GET")) {
       return res.status(503).json({success:false,code:"RECETTE_PROVIDER_DISABLED",message:"Paiements et fournisseurs IA désactivés en recette."});
    }
    return next();
  });
}
