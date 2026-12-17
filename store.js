/* Local data store: one IndexedDB record per battery in 'battery-tracker'.
   The automatic backup folder is remembered in a separate database, 'battery-tracker-meta'.
   Neither is ever upgraded: an upgrade waits for every other open copy of the app to close,
   and a copy frozen in a background tab can block it for good. For a new kind of data, add a database.
   Offers doc(path).set/update/delete and collection(name).onSnapshot, which is all index.html uses. */
const openStore = () => new Promise((resolve, reject) => {
  const req = indexedDB.open('battery-tracker'); // no version: opens whatever exists
  req.onupgradeneeded = () => req.result.createObjectStore('cells');
  req.onerror = () => reject(req.error);
  req.onsuccess = () => {
    const idb = req.result, listeners = new Set();
    const channel = 'BroadcastChannel' in self ? new BroadcastChannel('battery-tracker') : null;
    idb.onversionchange = () => idb.close();

    const read = () => new Promise((ok, fail) => {
      const tx = idb.transaction('cells'), s = tx.objectStore('cells'), ids = s.getAllKeys(), rows = s.getAll();
      tx.oncomplete = () => ok({ docs: ids.result.map((id, i) => ({ id, data: () => rows.result[i] })), metadata: { fromCache: false } });
      tx.onerror = tx.onabort = () => fail(tx.error);
    });
    const emit = async () => { const snap = await read(); listeners.forEach(l => l.next(snap)); };
    if (channel) channel.onmessage = () => emit().catch(() => {});

    /* Resolves only once the transaction has committed, so "saved" means saved. */
    const write = work => new Promise((ok, fail) => {
      const tx = idb.transaction('cells', 'readwrite', { durability: 'strict' });
      let missing = false;
      work(tx.objectStore('cells'), () => { missing = true; tx.abort(); });
      tx.oncomplete = ok;
      tx.onabort = () => fail(missing ? { code: 'missing' } : tx.error?.name === 'QuotaExceededError' ? { code: 'quota_exceeded' } : tx.error);
    }).then(async () => { channel?.postMessage(1); await emit(); });

    let metaDb;
    const openMeta = () => metaDb ||= new Promise((ok, fail) => {
      const q = indexedDB.open('battery-tracker-meta');
      q.onupgradeneeded = () => q.result.createObjectStore('meta');
      q.onsuccess = () => ok(q.result);
      q.onerror = () => { metaDb = null; fail(q.error); };
    });
    const metaTx = async (mode, work) => {
      const m = await openMeta();
      return new Promise((ok, fail) => {
        const tx = m.transaction('meta', mode), q = work(tx.objectStore('meta'));
        tx.oncomplete = () => ok(q.result);
        tx.onabort = () => fail(tx.error);
      });
    };

    resolve({
      meta: {
        get: key => metaTx('readonly', s => s.get(key)),
        set: (key, value) => metaTx('readwrite', s => s.put(value, key)),
        delete: key => metaTx('readwrite', s => s.delete(key)),
      },
      doc: path => {
        const id = path.split('/')[1];
        return {
          set: data => write(s => s.put(data, id)),
          update: data => write((s, abort) => { const g = s.get(id); g.onsuccess = () => g.result ? s.put({ ...g.result, ...data }, id) : abort(); }),
          delete: () => write(s => s.delete(id)),
        };
      },
      collection: () => ({
        onSnapshot: (next, error) => { const l = { next }; listeners.add(l); read().then(next, error); return () => listeners.delete(l); },
      }),
    });
  };
});
