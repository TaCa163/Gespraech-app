// Minimaler IndexedDB-Speicher: alles bleibt lokal im Browser.
const open = () => new Promise((res, rej) => {
  const r = indexedDB.open('gespraeche', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('rec', { keyPath: 'id' });
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => {
  const t = db.transaction('rec', mode); const s = t.objectStore('rec'); const out = fn(s);
  t.oncomplete = () => res(out && 'result' in out ? out.result : undefined); t.onerror = () => rej(t.error); }); };
export const put = rec => tx('readwrite', s => s.put(rec));
export const get = id => tx('readonly', s => s.get(id));
export const del = id => tx('readwrite', s => s.delete(id));
export const all = () => tx('readonly', s => s.getAll());
