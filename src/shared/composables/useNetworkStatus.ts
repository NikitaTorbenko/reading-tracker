import { computed, ref, watch } from 'vue';
import { useOnline } from '@vueuse/core';

export type NetworkStatus = 'online' | 'limited' | 'offline';

/** Tracks real request outcomes in addition to browser online/offline events. */
const externalReachable = ref<boolean | null>(null);
let probePromise: Promise<boolean> | null = null;

export function reportExternalNetworkResult(ok: boolean): void {
  externalReachable.value = ok;
}

/**
 * Same-origin probe that is never served from the app-shell cache.
 * Local data operations do not depend on this check.
 */
export async function probeConnectivity(force = false): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    externalReachable.value = false;
    return false;
  }
  if (!force && externalReachable.value === true && !probePromise) return true;
  if (probePromise) return probePromise;

  probePromise = (async () => {
    try {
      await fetch(`/?connectivity-probe=${Date.now()}`, { cache: 'no-store' });
      externalReachable.value = true;
      return true;
    } catch {
      externalReachable.value = false;
      return false;
    } finally {
      probePromise = null;
    }
  })();
  return probePromise;
}

export function useNetworkStatus() {
  const browserOnline = useOnline();

  const status = computed<NetworkStatus>(() => {
    if (!browserOnline.value) return 'offline';
    return externalReachable.value === false ? 'limited' : 'online';
  });

  watch(
    browserOnline,
    (online) => {
      if (online) void probeConnectivity(true);
      else externalReachable.value = false;
    },
    { immediate: true },
  );

  return { status, browserOnline, probeConnectivity };
}
