import test from 'node:test';
import assert from 'node:assert/strict';
import {askQwenTabletGuide,qwenGuideConfig} from '../src/modules/tablet-assist/qwen.ts';
const fakeEnv = {TABLET_QWEN_API_KEY:'unit-test-key'};
const capture = {image:' /9j/2Q=='.trim(),mimeType:'image/jpeg' as const,question:'Quel menu ?',consent:true as const};
const response = ()=>new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'Ouvrir Paramètres.'}}]}),{status:200});
test('Qwen : image et texte, requête unique sans outil ni voix',async()=>{
  let count=0;const fake:typeof fetch=async(url,init)=>{count++;assert.equal(url,'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions');assert.equal(init?.redirect,'error');assert.equal(new Headers(init?.headers).get('Authorization'),'Bearer unit-test-key');const body=JSON.parse(String(init?.body));assert.equal(body.model,'qwen3.5-flash');assert.equal(body.enable_thinking,false);assert.equal(body.max_tokens,256);assert.equal(body.stream,false);assert.equal(body.tools,undefined);assert.equal(body.messages[1].content[1].image_url.url,'data:image/jpeg;base64,/9j/2Q==');return response()};
  assert.equal(await askQwenTabletGuide(capture,'Guide sécurisé',fakeEnv,fake),'Ouvrir Paramètres.');assert.equal(count,1);
});
test('Qwen : aucune requête sans clé ou avec endpoint non autorisé',async()=>{let count=0;const fake:typeof fetch=async()=>{count++;return response()};await assert.rejects(()=>askQwenTabletGuide(capture,'Guide',{},fake));await assert.rejects(()=>askQwenTabletGuide(capture,'Guide',{...fakeEnv,TABLET_QWEN_BASE_URL:'https://untrusted.example/compatible-mode/v1'},fake));assert.equal(count,0)});
test('Qwen : hôte officiel de Francfort autorisé',()=>assert.equal(qwenGuideConfig({...fakeEnv,TABLET_QWEN_BASE_URL:'https://llm-test.eu-central-1.maas.aliyuncs.com/compatible-mode/v1/'})?.endpoint,'https://llm-test.eu-central-1.maas.aliyuncs.com/compatible-mode/v1/chat/completions'));
test('Qwen : quota dépassé ne déclenche pas de nouvelle requête',async()=>{let count=0;const fake:typeof fetch=async()=>{count++;return new Response('{}',{status:429})};await assert.rejects(()=>askQwenTabletGuide(capture,'Guide',fakeEnv,fake));assert.equal(count,1)});
test('Qwen : réponse tronquée ou appel outil refusés',async()=>{for(const choice of [{finish_reason:'length',message:{content:'Partiel'}},{finish_reason:'stop',message:{content:'Action',tool_calls:[{}]}}]){const fake:typeof fetch=async()=>new Response(JSON.stringify({choices:[choice]}),{status:200});await assert.rejects(()=>askQwenTabletGuide(capture,'Guide',fakeEnv,fake));}});
