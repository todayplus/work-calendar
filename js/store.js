// 기기 저장소(IndexedDB). 막혀 있으면 메모리로만 동작한다.
const DB = 'work-calendar', STORES = ['events', 'memos', 'ops', 'kv'];
let db = null;
export async function open() {
  try {
    db = await new Promise((ok, no) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => STORES.forEach((s) => r.result.createObjectStore(s));
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    });
    db.onversionchange = () => db.close();
    navigator.storage?.persist?.().catch(() => {});
  } catch { db = null; }
}
const done = (tx) => new Promise((ok, no) => { tx.oncomplete = ok; tx.onerror = tx.onabort = () => no(tx.error); });
/** changes: { events: { put: [[key,val]], del: [key] }, … } 를 한 번에(전부 또는 전무) 쓴다. */
export async function write(changes) {
  if (!db) return;
  const names = Object.keys(changes);
  const tx = db.transaction(names, 'readwrite');
  for (const n of names) {
    const s = tx.objectStore(n), c = changes[n];
    if (c.clear) s.clear();
    for (const k of c.del || []) s.delete(k);
    for (const [k, v] of c.put || []) s.put(v, k);
  }
  await done(tx);
}
export async function all(name) {
  if (!db) return new Map();
  const s = db.transaction(name).objectStore(name);
  const get = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const [k, v] = await Promise.all([get(s.getAllKeys()), get(s.getAll())]);
  return new Map(k.map((x, i) => [x, v[i]]));
}
