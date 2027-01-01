import test from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {once} from "node:events";
import net from "node:net";
test("true HTTP diagnostic chat: mocked provider text, image, quota failure, no paid API", async () => {
 const listener = net.createServer().listen(0,"127.0.0.1"); await once(listener,"listening");
 const port=(listener.address() as net.AddressInfo).port;
 await new Promise<void>(r=>listener.close(()=>r()));
 const child=spawn(process.execPath,["--import","./tests/fixtures/diagnostic-provider-mock.mjs","dist/server.cjs"],{env:{...process.env,
 NODE_ENV:"test",PORT:String(port),DATABASE_URL:"",ADMIN_SEED_PHONE:"+2250000000001",ADMIN_SEED_PASSWORD:"LocalTest_Only_123",
 GEMINI_API_KEY:"fixture-not-real",GEMINI_API_KEY_2:"",DEEPSEEK_API_KEY:"",QWEN_LIVE_ENABLED:"0",TWILIO_ACCOUNT_SID:"",TWILIO_AUTH_TOKEN:"",SMTP_USER:"",SMTP_APP_PASSWORD:""},stdio:["ignore","pipe","pipe"]});
 let logs=""; child.stdout.on("data",x=>logs+=x); child.stderr.on("data",x=>logs+=x);
 const request=async(path:string,body?:object,token?:string)=>{
  const res=await fetch("http://127.0.0.1:"+port+path,{method:body?"POST":"GET",headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},body:body?JSON.stringify(body):undefined});
  return {status:res.status,body:await res.json()};
 };
 try {
  for(let i=0;i<100;i++){if(child.exitCode!==null)throw Error(logs);try{if((await request("/api/health")).status===200)break;}catch{} await new Promise(r=>setTimeout(r,100));}
  const login=await request("/api/auth/login",{phoneNumber:"+2250000000001",password:"LocalTest_Only_123"});
  assert.equal(login.status,200,logs);
  const token=login.body.sessionToken;
  const first=await request("/api/chat",{message:"Panne fictive"},token);
  assert.equal(first.status,200,logs); assert.equal(first.body.reply,"Réponse de test");
  const second=await request("/api/chat",{message:"Photo fictive",file:"/9j/AAAA",mimeType:"image/jpeg"},token);
  assert.equal(second.status,200,logs); assert.equal(second.body.reply,"Photo de test analysée");
  const quota=await request("/api/chat",{message:"quota-fixture"},token);
  assert.equal(quota.status,429,logs); assert.equal(quota.body.success,false); assert.equal(quota.body.code,"AI_QUOTA");
 } finally {child.kill("SIGTERM");await once(child,"exit");}
});
