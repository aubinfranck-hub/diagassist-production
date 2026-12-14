import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const js=readFileSync("hpweb-extension/catalog.js","utf8");
const origin="https://fr.hp-web.in";
function fixture(stage:string, elements: any[], login=false) {
  let handler:any;
  let clicks=0;
  const document={querySelector:()=>login?{}:null,querySelectorAll:(selector:string)=>selector.includes(" h")?[]:elements};
  for(const e of elements) Object.assign(e,{
    innerText:e.text, getClientRects:()=>[true], closest:()=>null, querySelector:()=>null,
    getAttribute:(key:string)=>e[key] || null, matches:()=>false, click:()=>{clicks++;},
  });
  runInNewContext(js,{document,location:{href:origin+"/touch/site/layout/"+stage,pathname:"/touch/site/layout/"+stage,origin},URL,
    getComputedStyle:()=>({visibility:"visible"}), chrome:{runtime:{onMessage:{addListener:(fn:any)=>{handler=fn;}}}}});
  function call(action:string,fields:Record<string,unknown>={}) {
    let result:any;
    handler({target:"hpweb-catalog",action,...fields},null,(r:any)=>{result=r;});
    return JSON.parse(JSON.stringify(result));
  }
  return {call,clicks:()=>clicks};
}
test("guided catalogue reads current same-origin brand links, not credentials or foreign links",()=>{
  const f=fixture("makesOverview",[{text:"Toyota",href:"/touch/site/layout/modelOverview?makeId=fixture"},
    {text:"External",href:"https://example.org/touch/site/layout/modelOverview?makeId=fixture"}]);
  const v=f.call("read").view;
  assert.deepEqual(v.choices,[{key:"0",kind:"make",text:"Toyota",detail:"Toyota",selected:false}]);
  assert.equal(JSON.stringify(v).includes("makeId"),false);
  assert.deepEqual(f.call("choose",{...v.choices[0],stage:"makesOverview",text:"Hyundai"}),{ok:false,code:"confirm-equipment"});
  assert.deepEqual(f.call("choose",{...v.choices[0],stage:"modelOverview"}),{ok:false,code:"changed"});
  assert.equal(f.clicks(),0);
  assert.equal(f.call("choose",{...v.choices[0],stage:"makesOverview"}).ok,true);
  assert.equal(f.clicks(),1);
});
test("guided catalogue never shows or clicks visible controls at the sign-in wall",()=>{
  const f=fixture("makesOverview",[{text:"Toyota",href:"/touch/site/layout/modelOverview?makeId=fixture"}],true);
  assert.deepEqual(f.call("read"),{ok:true,view:{stage:"login",choices:[]}});
  assert.equal(f.call("choose",{key:"0",stage:"makesOverview",text:"Toyota"}).ok,false);
  assert.equal(f.clicks(),0);
});
