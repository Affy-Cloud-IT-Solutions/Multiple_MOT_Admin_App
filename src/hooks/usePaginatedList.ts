import { useState, useEffect, useCallback, useRef } from 'react';
import { BASE_URL } from '../context/DataContext';

interface UsePaginatedListOptions<T> {
  endpoint: string;
  authFetch: (url: string, init?: RequestInit) => Promise<Response>;
  params?: Record<string, string | number | boolean | undefined | null>;
  dataKey?: string;
  limit?: number;
  enabled?: boolean;
  debounceMs?: number;
}

export function usePaginatedList<T = any>({
  endpoint,
  authFetch,
  params = {},
  dataKey,
  limit = 20,
  enabled = true,
  debounceMs = 250,
}: UsePaginatedListOptions<T>) {
  const [items, setItems] = useState<T[]>([]);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requestSeqRef = useRef(0);
  const paramsKey = JSON.stringify(params);

  const loadPage = useCallback(
    async (targetPage: number, mode: 'initial' | 'more' | 'refresh' = 'initial') => {
      if (!enabled) return;
      const reqSeq = ++requestSeqRef.current;

      if (mode === 'more') setLoadingMore(true);
      else if (mode === 'refresh') setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const parsedParams = JSON.parse(paramsKey) as Record<string, any>;
        const qsParts = [
          `page=${encodeURIComponent(String(targetPage))}`,
          `limit=${encodeURIComponent(String(limit))}`,
          'paginated=true',
        ];
        Object.entries(parsedParams).forEach(([k, v]) => {
          if (v !== undefined && v !== null && String(v).trim() !== '') {
            qsParts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
          }
        });

        const sep = endpoint.includes('?') ? '&' : '?';
        const res = await authFetch(`${BASE_URL}${endpoint}${sep}${qsParts.join('&')}`);
        const data = await res.json();

        if (reqSeq !== requestSeqRef.current) return;

        if (!res.ok) {
          throw new Error(data?.error || 'Failed to load list');
        }

        const rawList: T[] = Array.isArray(data)
          ? data
          : Array.isArray(data?.items)
          ? data.items
          : dataKey && Array.isArray(data?.[dataKey])
          ? data[dataKey]
          : [];

        const nextTotal = Number(data?.totalCount ?? data?.total ?? rawList.length);
        const nextTotalPages = Number(data?.totalPages ?? Math.max(1, Math.ceil(nextTotal / limit)));
        const nextHasMore =
          typeof data?.hasNextPage === 'boolean'
            ? data.hasNextPage
            : targetPage < nextTotalPages;

        setPage(targetPage);
        setTotalCount(nextTotal);
        setTotalPages(nextTotalPages);
        setHasMore(nextHasMore);

        setItems((prev) => {
          if (targetPage === 1) return rawList;
          const seen = new Set(prev.map((it: any) => String(it?.id || it?._id || '')));
          const appended = rawList.filter((it: any) => {
            const id = String(it?.id || it?._id || '');
            if (!id) return true;
            if (seen.has(id)) return false;
            seen.add(id);
            return true;
          });
          return [...prev, ...appended];
        });
      } catch (err: any) {
        if (reqSeq === requestSeqRef.current) {
          setError(err?.message || 'Could not load items');
        }
      } finally {
        if (reqSeq === requestSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
          setRefreshing(false);
        }
      }
    },
    [endpoint, authFetch, paramsKey, dataKey, limit, enabled]
  );

  useEffect(() => {
    if (!enabled) return;
    const timer = setTimeout(() => {
      loadPage(1, 'initial');
    }, debounceMs);
    return () => clearTimeout(timer);
  }, [loadPage, enabled, debounceMs]);

  const refresh = useCallback(() => {
    return loadPage(1, 'refresh');
  }, [loadPage]);

  const loadMore = useCallback(() => {
    if (!enabled || loading || loadingMore || refreshing || !hasMore) return;
    return loadPage(page + 1, 'more');
  }, [enabled, loading, loadingMore, refreshing, hasMore, loadPage, page]);

  const handleScrollNearEnd = useCallback(
    (event: any) => {
      const { layoutMeasurement, contentOffset, contentSize } = event?.nativeEvent || {};
      if (!layoutMeasurement || !contentOffset || !contentSize) return;
      const paddingToBottom = 140;
      if (layoutMeasurement.height + contentOffset.y >= contentSize.height - paddingToBottom) {
        loadMore();
      }
    },
    [loadMore]
  );

  return {
    items,
    setItems,
    page,
    totalCount,
    totalPages,
    hasMore,
    loading,
    loadingMore,
    refreshing,
    error,
    refresh,
    loadMore,
    handleScrollNearEnd,
  };
}
