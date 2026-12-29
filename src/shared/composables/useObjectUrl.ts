import { onBeforeUnmount } from 'vue';

/**
 * Manages object URLs for Blobs and revokes them on unmount.
 * Uses object identity to avoid leaking URLs for the same Blob.
 */
export function useObjectUrl() {
  const urls = new WeakMap<Blob, string>();
  const allUrls = new Set<string>();

  function getUrl(blob: Blob | null | undefined): string | null {
    if (!blob) return null;
    const existing = urls.get(blob);
    if (existing) return existing;

    const url = URL.createObjectURL(blob);
    urls.set(blob, url);
    allUrls.add(url);
    return url;
  }

  function revokeAll() {
    for (const url of allUrls) {
      URL.revokeObjectURL(url);
    }
    allUrls.clear();
  }

  onBeforeUnmount(() => {
    revokeAll();
  });

  return { getUrl, revokeAll };
}
