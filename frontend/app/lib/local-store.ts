'use client';

import { useCallback, useSyncExternalStore } from 'react';

const EVENT = 'applymate-storage';

function subscribe(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(EVENT, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(EVENT, callback);
  };
}

/**
 * The app was briefly called ApplyWise. Move settings saved under the old
 * "applywise-" names (theme, last refresh, Apply clicks) to "applymate-".
 */
export function migrateOldKeys(storage: Storage) {
  const oldKeys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((key): key is string => Boolean(key?.startsWith('applywise-')));
  for (const oldKey of oldKeys) {
    const newKey = `applymate-${oldKey.slice('applywise-'.length)}`;
    const value = storage.getItem(oldKey);
    if (storage.getItem(newKey) === null && value !== null) storage.setItem(newKey, value);
    storage.removeItem(oldKey);
  }
  window.dispatchEvent(new Event(EVENT));
}

export function writeLocal(key: string, value: string) {
  window.localStorage.setItem(key, value);
  window.dispatchEvent(new Event(EVENT));
}

/**
 * Reads a localStorage value without a hydration mismatch: the server render
 * and the first client render both use `fallback`, then the stored value.
 */
export function useLocalValue(key: string, fallback: string): [string, (value: string) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => window.localStorage.getItem(key) ?? fallback,
    () => fallback,
  );
  const set = useCallback((next: string) => writeLocal(key, next), [key]);
  return [value, set];
}
