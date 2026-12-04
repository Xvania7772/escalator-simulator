// Небольшая обёртка над IndexedDB: kv (метаданные), pages (страницы индекса), covers (обложки)
let dbp = null;
function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open('vinyl', 2);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('pages')) db.createObjectStore('pages', { autoIncrement: true });
      if (!db.objectStoreNames.contains('covers')) db.createObjectStore('covers');
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');   // ключ трека -> Blob (офлайн)
      if (!db.objectStoreNames.contains('fmeta')) db.createObjectStore('fmeta');   // ключ трека -> {size, t, pin, mime}
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return dbp;
}
function tx(store, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let out;
    const req = fn(s);
    if (req) req.onsuccess = () => { out = req.result; };
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}
export const db = {
  get: (store, k) => tx(store, 'readonly', (s) => s.get(k)).catch(() => undefined),
  put: (store, k, v) => tx(store, 'readwrite', (s) => (k == null ? s.put(v) : s.put(v, k))).catch(() => {}),
  add: (store, v) => tx(store, 'readwrite', (s) => s.add(v)).catch(() => {}),
  all: (store) => tx(store, 'readonly', (s) => s.getAll()).catch(() => []),
  clear: (store) => tx(store, 'readwrite', (s) => s.clear()).catch(() => {}),
  del: (store, k) => tx(store, 'readwrite', (s) => s.delete(k)).catch(() => {}),
  keys: (store) => tx(store, 'readonly', (s) => s.getAllKeys()).catch(() => []),
  // запись, которая сообщает об ошибке (нужно для «нет места»)
  putStrict: (store, k, v) => tx(store, 'readwrite', (s) => s.put(v, k)),
};
