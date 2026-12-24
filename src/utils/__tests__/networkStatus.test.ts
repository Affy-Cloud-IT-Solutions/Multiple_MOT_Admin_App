import { AppState } from 'react-native';
import {
  checkServerReachability,
  evaluateNetInfoState,
  installNetworkMonitor,
  isNetworkFailureError,
} from '../networkStatus';

describe('networkStatus utilities', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    delete (globalThis as any).__motRawFetch;
    jest.restoreAllMocks();
  });

  test('evaluateNetInfoState handles disconnected, unreachable, online, and unknown states', () => {
    expect(evaluateNetInfoState({ isConnected: false, isInternetReachable: false })).toBe('offline');
    expect(evaluateNetInfoState({ isConnected: true, isInternetReachable: false })).toBe('offline');
    expect(evaluateNetInfoState({ isConnected: true, isInternetReachable: true })).toBe('online');
    expect(evaluateNetInfoState({ isConnected: true, isInternetReachable: null })).toBe('unknown');
    expect(evaluateNetInfoState(null)).toBe('unknown');
  });

  test('isNetworkFailureError recognizes transport errors and ignores non-network errors', () => {
    expect(isNetworkFailureError(new TypeError('Network request failed'))).toBe(true);
    expect(isNetworkFailureError(new Error('Failed to fetch'))).toBe(true);
    expect(isNetworkFailureError(new Error('Unable to resolve host "api.ondoorcarservice.com"'))).toBe(true);
    expect(isNetworkFailureError(new Error('Invalid credentials'))).toBe(false);
    expect(isNetworkFailureError(null)).toBe(false);
  });

  test('checkServerReachability returns true on HTTP response and false on transport failure', async () => {
    const okFetch = jest.fn().mockResolvedValue({ status: 200 });
    await expect(checkServerReachability('https://example.com/api/health', okFetch as any)).resolves.toBe(true);

    const failFetch = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    await expect(checkServerReachability('https://example.com/api/health', failFetch as any)).resolves.toBe(false);
  });

  test('installNetworkMonitor notifies offline on unreachable probe and recovers on next successful request', async () => {
    const removeMock = jest.fn();
    jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: removeMock } as any);

    const probeFetch = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    globalThis.fetch = probeFetch as any;

    const statuses: boolean[] = [];
    const monitor = installNetworkMonitor({
      healthCheckUrl: 'https://api.ondoorcarservice.com/api/health',
      onStatusChange: (offline) => statuses.push(offline),
      offlinePollIntervalMs: 60000,
      fallbackOnlinePollIntervalMs: 60000,
    });

    try {
      // Wait for initial in-flight reachability check to settle
      await expect(monitor.triggerCheck()).resolves.toBe(false);
      expect(statuses).toEqual([true]);

      // Simulate network turning back on and an API call succeeding
      probeFetch.mockResolvedValue({ status: 200 });
      await globalThis.fetch('https://api.ondoorcarservice.com/api/garages');
      expect(statuses).toEqual([true, false]);
    } finally {
      monitor.cleanup();
    }

    expect(removeMock).toHaveBeenCalled();
    expect(globalThis.fetch).toBe(probeFetch);
  });
});
