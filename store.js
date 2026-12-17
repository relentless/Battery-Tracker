/* Local data store: one IndexedDB object store, one record per battery,
   plus a small 'meta' store that remembers the automatic backup folder.
   Offers doc(path).set/update/delete and collection(name).onSnapshot, which is all index.html uses. */
const openStore = () => new Promise((resolve, reject) => {
  const req = indexedDB.open('battery-tracker', 2);
  req.onupgradeneeded = () => {
    for (const name of ['cells', 'meta']) if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name);
  };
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

    const metaTx = (mode, work) => new Promise((ok, fail) => {
      const tx = idb.transaction('meta', mode), q = work(tx.objectStore('meta'));
      tx.oncomplete = () => ok(q.result);
      tx.onabort = () => fail(tx.error);
    });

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
