import { keepPreviousData, QueryCache, QueryClient, MutationCache, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '../ui/toast';
import { api, ApiError } from './api';
import type { Me } from './types';

// The 12 hours are over, or somebody stopped this access: back to the sign-in page
const signedOut = (error: Error) => { if (error instanceof ApiError && error.status === 401) client.setQueryData(['me'], null); };
export const client: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError: signedOut }), mutationCache: new MutationCache({ onError: signedOut }),
  defaultOptions: { queries: { staleTime: 15_000, retry: (n, e) => n < 2 && e instanceof ApiError && (e.status === 0 || e.status >= 500) } },
});

export const useGet = <T>(path: string, enabled = true) => useQuery({ queryKey: [path], queryFn: () => api<T>('GET', path), enabled });

/** Null = nobody is signed in. Asked again every minute, so new requests show up in the menu. */
export const useSession = () => useQuery({
  queryKey: ['me'], refetchInterval: 60_000,
  queryFn: () => api<Me>('GET', '/me').catch((e: ApiError) => { if (e.status === 401) return null; throw e; }),
});

/** One change. Afterwards everything on the screen is asked for again. */
export function useAction<V = void, R = unknown>(run: (value: V) => Promise<R>, done?: string, after?: (result: R, value: V) => void) {
  const all = useQueryClient(), toast = useToast();
  return useMutation({
    mutationFn: run,
    onSuccess: async (result, value) => {
      if (done) toast(done);
      after?.(result, value);
      await all.invalidateQueries();
    },
  });
}

/** A long list that comes in pages. `next` gives the end of the address that asks for the rows after this one. */
export const usePages = <Page, Row>(path: string, rows: (p: Page) => Row[], next: (last: Row) => string, size = 50) => useInfiniteQuery({
  queryKey: [path, 'pages'], initialPageParam: '', placeholderData: keepPreviousData,
  queryFn: ({ pageParam }) => api<Page>('GET', path + pageParam),
  getNextPageParam: (last) => { const all = rows(last); return all.length === size ? next(all[size - 1]) : undefined; },
});
