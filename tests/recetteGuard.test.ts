import test from "node:test";
import assert from "node:assert/strict";
import { assertRecetteEnvironment } from "../src/modules/security/recetteGuard";
const valid = {DIAGASSIST_RECETTE:"1",NODE_ENV:"production",DATABASE_URL:"postgresql://diagassist_recette:"+"d".repeat(32)+"@postgres-recette:5432/diagassist_recette_202701",APP_URL:"https://diagassist-recette.example.test",ADMIN_SEED_PHONE:"+2250000000123",RECETTE_ACCESS_PASSWORD:"a".repeat(32),ADMIN_SECRET:"b".repeat(32),ADMIN_SEED_PASSWORD:"c".repeat(32),QWEN_LIVE_ENABLED:"0",PAIEMENT_MANUEL:"0"};
test("recette guard permits only the dedicated private DB and HTTPS test URL, with independent secrets",()=>{
 assert.equal(assertRecetteEnvironment(valid),true);
 assert.equal(assertRecetteEnvironment({}),false);
 for (const invalid of [
  {DATABASE_URL: valid.DATABASE_URL.replace("postgres-recette","production-db")},
  {DATABASE_URL: valid.DATABASE_URL.replace("diagassist_recette_202701","prod")},
  {APP_URL:"https://diagassist.app"},
  {APP_URL:"http://diagassist-recette.example.test"},
  {RECETTE_ACCESS_PASSWORD:valid.ADMIN_SECRET},
  {ADMIN_SEED_PHONE:"+2250700000000"},
  {NODE_ENV:"development"},
  {JEKO_API_KEY:"do-not-print"},
  {GEMINI_API_KEY:"do-not-print"},
  {QWEN_LIVE_ENABLED:"1"},
  {QWEN_LIVE_WORKSPACE_ID:"do-not-print"},
  {PAIEMENT_MANUEL:"1"},
  {TWILIO_AUTH_TOKEN:"do-not-print"}
 ]) assert.throws(()=>assertRecetteEnvironment({...valid,...invalid}), e=> e instanceof Error && !e.message.includes("do-not-print"));
});
