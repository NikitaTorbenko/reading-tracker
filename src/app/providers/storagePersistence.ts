/**
 * Requests persistent storage when supported (best-effort).
 * Never treated as a guarantee of data safety — regular backups remain necessary.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.persist !== 'function'
  ) {
    return false;
  }

  try {
    return await navigator.storage.persist();
  } catch (error) {
    console.warn('[storage] persistent storage request failed', error);
    return false;
  }
}
