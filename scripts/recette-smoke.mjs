import assert from "node:assert/strict";
const base = "http://127.0.0.1:3000";
let cookie = "", token = "";
async function request(path, body, extra = {}) {
  const response = await fetch(base + path,{method:body === undefined ? "GET" : "POST",redirect:"manual",
    headers:{...(cookie?{cookie}:{}),...(token?{authorization:"Bearer "+token}:{}),...(body===undefined?{}:{"content-type":"application/json"}),...extra},
    body:body===undefined?undefined:JSON.stringify(body)});
  let data=null; if ((response.headers.get("content-type")||"").includes("application/json")) data=await response.json();
  return {status:response.status,headers:response.headers,data};
}
try {
  assert.equal((await request("/api/health")).status,200);
  const ready=await request("/api/ready");
  assert.equal(ready.status,200); assert.equal(ready.data.status,"ready");
  assert.match(ready.headers.get("x-robots-tag")||"",/noindex/);
  assert.equal((await request("/")).status,401);
  assert.equal((await request("/api/diagnostic/config")).status,401);
  const unlock=await fetch(base+"/recette-access",{method:"POST",redirect:"manual",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({password:process.env.RECETTE_ACCESS_PASSWORD||""})});
  assert.equal(unlock.status,303);
  cookie=(unlock.headers.get("set-cookie")||"").split(";")[0]; assert.ok(cookie.startsWith("__Host-diagassist-recette="));
  assert.equal((await request("/")).status,200);
  const scan=await request("/api/diagnostic/config");
  assert.equal(scan.status,200);assert.equal(scan.data.paymentsReady,false);
  const login=await request("/api/auth/login",{phoneNumber:process.env.ADMIN_SEED_PHONE,password:process.env.ADMIN_SEED_PASSWORD});
  assert.equal(login.status,200);token=login.data.sessionToken;assert.ok(token);
  assert.equal((await request("/api/diagnostic/admin/setup")).status,200);
  const booking=await request("/api/diagnostic/bookings");
  assert.equal(booking.status,200);assert.ok(Array.isArray(booking.data.bookings));
  const assistance=await request("/api/assistance/status");
  assert.equal(assistance.status,200);assert.equal(assistance.data.paymentConfigured,false);
  assert.equal((await request("/api/live/providers")).data.qwenPilot,false);
  assert.equal((await request("/api/chat",{message:"Test fictif uniquement"})).status,503);
  assert.equal((await request("/api/payments/jeko/webhook",{reference:"test-fictif",status:"success"})).status,503);
  console.log("OK : application prête, accès privé, Scan Express, Assistance, IA/paiements bloqués (aucune transaction).");
} catch (error) {
  console.error("Échec smoke recette :", error?.message || "erreur"); process.exitCode=1;
}
