import { AppState, AppStateStatus, NativeModules } from 'react-native';

export type NetworkConnectivityState = 'online' | 'offline' | 'unknown';

export interface NetInfoSnapshot {
  isConnected?: boolean | null;
  isInternetReachable?: boolean | null;
}

export interface NetworkMonitorOptions {
  healthCheckUrl: string;
  onStatusChange: (isOffline: boolean) => void;
  offlinePollIntervalMs?: number;
  fallbackOnlinePollIntervalMs?: number;
  timeoutMs?: number;
}

const NETWORK_ERROR_PATTERNS = [
  'network request failed',
  'failed to fetch',
  'networkerror',
  'network error',
  'internet connection appears to be offline',
  'unable to resolve host',
  'econnrefused',
  'enotfound',
  'etimedout',
  'err_internet_disconnected',
  'err_network_changed',
  'the request timed out',
];

/**
 * Classifies a NetInfo snapshot into 'online', 'offline', or 'unknown'.
 * Treats explicit disconnection or explicit unreachable internet as 'offline'.
 */
export function evaluateNetInfoState(state: NetInfoSnapshot | null | undefined): NetworkConnectivityState {
  if (!state) return 'unknown';
  if (state.isConnected === false) return 'offline';
  if (state.isInternetReachable === false) return 'offline';
  if (state.isConnected === true && state.isInternetReachable === true) return 'online';
  return 'unknown';
}

/**
 * Returns true if the thrown value looks like a connectivity/transport failure
 * (rather than an application-level HTTP error or caller-cancelled request).
 */
export function isNetworkFailureError(error: unknown): boolean {
  if (!error) return false;
  const name = typeof (error as any).name === 'string' ? (error as any).name.toLowerCase() : '';
  const msg = typeof (error as any).message === 'string'
    ? (error as any).message.toLowerCase()
    : String(error).toLowerCase();

  if (NETWORK_ERROR_PATTERNS.some((p) => msg.includes(p))) {
    return true;
  }
  return name === 'typeerror' && (msg.includes('network') || msg.includes('fetch'));
}

/**
 * Performs an active lightweight probe against the backend health endpoint
 * using the raw unpatched fetch function so probes never loop.
 */
export async function checkServerReachability(
  healthCheckUrl: string,
  fetchFn: typeof fetch = globalThis.fetch,
  timeoutMs: number = 4000
): Promise<boolean> {
  if (typeof fetchFn !== 'function') return true;

  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;

  try {
    const fetchPromise = fetchFn(healthCheckUrl, {
      method: 'GET',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
      ...(controller ? { signal: controller.signal } : {}),
    });

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        if (controller) {
          try {
            controller.abort();
          } catch {}
        }
        reject(new Error('Network request failed: timeout'));
      }, timeoutMs);
    });

    const response = await Promise.race([fetchPromise, timeoutPromise]);
    return Boolean(response && typeof response.status === 'number');
  } catch {
    return false;
  } finally {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
  }
}

/**
 * Safely attaches @react-native-community/netinfo only when the native module
 * is compiled into the current app binary (prevents crashes on un-rebuilt Metro reloads).
 */
function tryLoadNetInfo(): {
  addEventListener: (listener: (state: NetInfoSnapshot) => void) => () => void;
  fetch: () => Promise<NetInfoSnapshot>;
} | null {
  try {
    if (!NativeModules || !NativeModules.RNCNetInfo) {
      return null;
    }
    const mod = require('@react-native-community/netinfo');
    const netInfo = mod?.default || mod;
    if (netInfo && typeof netInfo.addEventListener === 'function' && typeof netInfo.fetch === 'function') {
      return netInfo;
    }
  } catch {}
  return null;
}

/**
 * Installs a resilient, app-wide network monitor combining:
 * 1. OS-level NetInfo events (when native module is linked)
 * 2. Active health-endpoint reachability probing
 * 3. Global fetch transport error interception & recovery
 * 4. AppState foreground resume checks
 */
export function installNetworkMonitor(options: NetworkMonitorOptions): {
  triggerCheck: () => Promise<boolean>;
  cleanup: () => void;
} {
  const {
    healthCheckUrl,
    onStatusChange,
    offlinePollIntervalMs = 4000,
    fallbackOnlinePollIntervalMs = 12000,
    timeoutMs = 4000,
  } = options;

  let disposed = false;
  let currentOffline = false;
  let inFlightProbe: Promise<boolean> | null = null;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;

  const rawFetch: typeof fetch = (globalThis as any).__motRawFetch || globalThis.fetch;
  if (typeof rawFetch === 'function' && !(globalThis as any).__motRawFetch) {
    (globalThis as any).__motRawFetch = rawFetch;
  }

  const netInfo = tryLoadNetInfo();
  const hasNativeNetInfo = Boolean(netInfo);

  const schedulePoll = () => {
    if (disposed) return;
    if (pollTimer !== null) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
    const delay = currentOffline
      ? offlinePollIntervalMs
      : hasNativeNetInfo
        ? 0
        : fallbackOnlinePollIntervalMs;

    if (delay > 0) {
      pollTimer = setTimeout(() => {
        if (!disposed) {
          verifyReachability().catch(() => {});
        }
      }, delay);
    }
  };

  const applyOfflineState = (nextOffline: boolean) => {
    if (disposed) return;
    if (nextOffline !== currentOffline) {
      currentOffline = nextOffline;
      onStatusChange(nextOffline);
    }
    schedulePoll();
  };

  const verifyReachability = async (): Promise<boolean> => {
    if (disposed) return !currentOffline;
    if (inFlightProbe) return inFlightProbe;

    inFlightProbe = (async () => {
      try {
        // If NetInfo already tells us radio/data is disconnected, no need to wait on HTTP timeout.
        if (netInfo) {
          try {
            const snap = await netInfo.fetch();
            if (evaluateNetInfoState(snap) === 'offline') {
              applyOfflineState(true);
              return false;
            }
          } catch {}
        }

        const reachable = await checkServerReachability(healthCheckUrl, rawFetch, timeoutMs);
        applyOfflineState(!reachable);
        return reachable;
      } finally {
        inFlightProbe = null;
      }
    })();

    return inFlightProbe;
  };

  // Subscribe to OS NetInfo changes when compiled into binary
  let unsubscribeNetInfo: (() => void) | null = null;
  if (netInfo) {
    try {
      unsubscribeNetInfo = netInfo.addEventListener((snap: NetInfoSnapshot) => {
        if (disposed) return;
        const status = evaluateNetInfoState(snap);
        if (status === 'offline') {
          applyOfflineState(true);
        } else if (status === 'online') {
          applyOfflineState(false);
        } else {
          verifyReachability().catch(() => {});
        }
      });
    } catch {}
  }

  // Subscribe to foreground resume
  const appStateSub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
    if (nextState === 'active' && !disposed) {
      verifyReachability().catch(() => {});
    }
  });

  // Hook global fetch so any transport failure triggers instant detection
  // and any successful HTTP response clears offline state.
  let didPatchFetch = false;
  if (typeof globalThis.fetch === 'function' && !(globalThis.fetch as any).__motWrapped) {
    const wrappedFetch = async (input: any, init?: any) => {
      const targetUrl = typeof input === 'string' ? input : input?.url || '';
      const isHealthProbe = Boolean(targetUrl && targetUrl === healthCheckUrl);
      try {
        const res = await rawFetch(input, init);
        if (!disposed && !isHealthProbe && currentOffline) {
          applyOfflineState(false);
        }
        return res;
      } catch (err) {
        if (!disposed && !isHealthProbe && !init?.signal?.aborted && isNetworkFailureError(err)) {
          verifyReachability().catch(() => {});
        }
        throw err;
      }
    };
    (wrappedFetch as any).__motWrapped = true;
    globalThis.fetch = wrappedFetch as typeof fetch;
    didPatchFetch = true;
  }

  // Run initial check on startup
  verifyReachability().catch(() => {});

  return {
    triggerCheck: verifyReachability,
    cleanup: () => {
      disposed = true;
      if (pollTimer !== null) {
        clearTimeout(pollTimer);
        pollTimer = null;
      }
      if (unsubscribeNetInfo) {
        try {
          unsubscribeNetInfo();
        } catch {}
      }
      try {
        appStateSub.remove();
      } catch {}
      if (didPatchFetch && rawFetch) {
        globalThis.fetch = rawFetch;
      }
    },
  };
}
