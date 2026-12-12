import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const script = readFileSync("hpweb-extension/content-hpweb.js", "utf8");
function view(anchors: [string,string][], login = false): any {
  let onMessage: any;
  const document = {
    querySelector: () => login ? {} : null,
    querySelectorAll: () => anchors.map(([innerText, href])=>({
      innerText, getBoundingClientRect:()=>({width:1,height:1}), getAttribute:()=>href,
    })),
  };
  runInNewContext(script, {
    document, chrome:{runtime:{onMessage:{addListener:(callback:unknown)=>{onMessage=callback;}}}},
    getComputedStyle:()=>({display:"block",visibility:"visible"}), URL,
    location:{href:"https://fr.hp-web.in/touch/site/layout/models"},
  });
  let response: any;
  onMessage({target:"hpweb-content",action:"licensed-view"},null,(value:unknown)=>{response=value;});
  return JSON.parse(JSON.stringify(response));
}
test("HP-Web viewer lists only visible catalogue document links and no session tokens",()=>{
  const url="https://fr.hp-web.in/touch/site/layout/wiring?documentId=fixture";
  const result=view([
    ["Schéma électrique",url],["Schéma électrique doublon",url],
    ["Schéma externe","https://example.net/touch/site/layout/wiring"],
    ["Schéma avec jeton",url+"&token=secret"],["Connexion","/login"],
  ]);
  assert.deepEqual(result,{ok:true,view:{loginRequired:false,documents:[{title:"Schéma électrique",url}]}});
});
test("HP-Web viewer reads no documents from a login screen",()=>{
  assert.deepEqual(view([["Schéma électrique","/touch/site/layout/wiring"]],true),
    {ok:true,view:{loginRequired:true,documents:[]}});
});
