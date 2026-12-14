type Document = { title: string; url: string; category?: string };
const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const safeKeys = ["makeId", "modelGroupId", "modelTypeId", "documentId", "sectionId", "categoryId", "systemId"];
const routeKeys: Record<string, string[]> = {
  electronicComfort: ["typeId", "currentSubject", "currentPage", "vFSystemId", "selectedComponentNumber", "groupId", "currentSubPage", "haynesComfortElectronics", "fromVesa"],
  electronicSystems: ["typeId", "currentSubject", "groupId", "currentPage", "vesaEM"],
  repairManuals: ["typeId", "modelId", "groupId", "storyId", "altView", "extraInfo"],
  repairTimes: ["typeId", "groupId"],
  adjustmentData: ["typeId", "groupId", "fromOverview"],
};

export function filterHpWebDocuments<T extends Document>(docs: T[], text: string, category = ""): T[] {
  const keywords = normalize(text).trim().split(/\s+/).filter(Boolean);
  return docs.filter(doc => {
    const summary = normalize(doc.title + " " + (doc.category || ""));
    return (!category || doc.category === category) && keywords.every(word => summary.includes(word));
  });
}

export function licensedHpWebLinks(value: unknown, maxTitleLength = 100): Document[] {
  if (!Array.isArray(value)) return [];
  const links: Document[] = [];
  const seen = new Set<string>();
  for (const entry of value.slice(0, 25)) {
    try {
      const title = typeof entry?.title === "string" ? entry.title.trim() : "";
      if (typeof entry?.url !== "string" || !title || title.length > maxTitleLength) continue;
      const url = new URL(entry.url);
      if (url.origin !== "https://fr.hp-web.in" || url.username || url.password || url.hash || url.href.length > 400) continue;
      if (!/^\/touch\/site\/layout\/[A-Za-z][A-Za-z0-9_-]*$/.test(url.pathname)) continue;
      const pairs = [...url.searchParams];
      const allowed = new Set([...safeKeys, ...(Object.hasOwn(routeKeys, url.pathname.split("/").at(-1)!) ? routeKeys[url.pathname.split("/").at(-1)!] : [])]);
      if (pairs.some(([key, v]) => !allowed.has(key) || !/^[A-Za-z0-9_-]{1,64}$/.test(v)) ||
          new Set(pairs.map(([key]) => key)).size !== pairs.length || seen.has(url.href)) continue;
      seen.add(url.href);
      links.push({ title, url: url.href });
    } catch { /* Ignore unsafe or invalid metadata. */ }
  }
  return links;
}
