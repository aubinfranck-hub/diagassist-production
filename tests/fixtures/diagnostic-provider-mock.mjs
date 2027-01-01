// Deliberately fail closed: never allow an outbound provider request in this test process.
globalThis.fetch = async (input, init = {}) => {
  const url = String(input instanceof Request ? input.url : input);
  if (!url.startsWith("https://generativelanguage.googleapis.com/")) throw new Error("unexpected outbound URL in mock test");
  const payload = JSON.parse(typeof init.body === "string" ? init.body : await input.text());
  const text = JSON.stringify(payload.contents);
  if (text.includes("quota-fixture")) return new Response(JSON.stringify({error:{code:429,status:"RESOURCE_EXHAUSTED",message:"exceeded your current quota"}}),{status:429,headers:{"Content-Type":"application/json"}});
  const last = payload.contents.at(-1);
  const image = last?.parts?.some(p=>p.inlineData?.mimeType==="image/jpeg");
  return new Response(JSON.stringify({candidates:[{content:{role:"model",parts:[{text:image?"Photo de test analysée":"Réponse de test"}]},finishReason:"STOP"}],usageMetadata:{promptTokenCount:10,candidatesTokenCount:5,totalTokenCount:15}}),{status:200,headers:{"Content-Type":"application/json"}});
};
