import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import assert from "node:assert/strict";

test("licensed viewer refuses an ambiguous tab and reads only the unique HP-Web tab", async () => {
  let listener: any;
  let tabs = [{ id: 7, url: "https://fr.hp-web.in/" }, { id: 8, url: "https://fr.hp-web.in/touch/site/layout/electronicComfort" }];
  const reads: number[] = [];
  const chrome = {
    runtime: { onMessage: { addListener: (cb: unknown) => { listener = cb; } } },
    tabs: { query: async () => tabs, sendMessage: (id: number, _request: unknown, callback: (res: unknown) => void) => {
      reads.push(id); callback({ view: { documents: [] } });
    } },
  };
  runInNewContext(readFileSync(new URL("../hpweb-extension/background.js", import.meta.url), "utf8"), { chrome, URL });
  const request = () => new Promise<any>(resolve => listener({ target: "hpweb-background", action: "licensed-view" }, {}, resolve));
  assert.equal((await request()).code, "multiple-hpweb-tabs");
  assert.deepEqual(reads, []);
  tabs = [tabs[1]];
  assert.equal((await request()).ok, true);
  assert.deepEqual(reads, [8]);
});
