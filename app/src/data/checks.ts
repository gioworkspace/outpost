// Checklist completion stored locally in IndexedDB, keyed by advice id + version + item id.
import { useEffect, useState, useSyncExternalStore } from 'react';

const DB_NAME = 'outpost';
const STORE = 'checks';
let cache: Record<string, boolean> = {};
let loaded = false;
const subs = new Set<() => void>();
let dbp: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}

export async function loadChecks() {
  try {
    const db = await open();
    await new Promise<void>((res) => {
      const tx = db.transaction(STORE, 'readonly');
      const st = tx.objectStore(STORE);
      const req = st.openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (c) { cache[String(c.key)] = !!c.value; c.continue(); } else res();
      };
      req.onerror = () => res();
    });
  } catch { /* IndexedDB unavailable: fall back to memory */ }
  loaded = true;
  cache = { ...cache };
  subs.forEach((f) => f());
}

export function checkKey(adviceId: string, version: number, itemId: string) { return `${adviceId}@v${version}:${itemId}`; }

export async function setCheck(key: string, value: boolean) {
  cache = { ...cache, [key]: value };
  subs.forEach((f) => f());
  try {
    const db = await open();
    const tx = db.transaction(STORE, 'readwrite');
    if (value) tx.objectStore(STORE).put(true, key); else tx.objectStore(STORE).delete(key);
  } catch { /* memory only */ }
}

export function useChecks(): { checks: Record<string, boolean>; ready: boolean } {
  const checks = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => cache);
  const [ready, setReady] = useState(loaded);
  useEffect(() => { if (!loaded) loadChecks().then(() => setReady(true)); }, []);
  return { checks, ready };
}
