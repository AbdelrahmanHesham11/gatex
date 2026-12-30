import { focusManager, onlineManager, QueryCache, QueryClient, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as Network from 'expo-network';
import { useRef, useState } from 'react';
import { AppState } from 'react-native';
import { api, ApiError, endSession, forgetTokens, OfflineError } from './api';
import { reportError } from './crashes';
import { leftSession, session, useSignedIn } from './session';
import { useT } from './settings';
import type { Me, MyUnit, Unit } from './types';

export const queries = new QueryClient({
  queryCache: new QueryCache({ onError: reportError }),
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      networkMode: 'always', // our own errors say "offline"
      retry: (times, error) => times < 2 && (error instanceof OfflineError || (error instanceof ApiError && error.status >= 500)),
    },
  },
});
AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
onlineManager.setEventListener((online) => {
  const listening = Network.addNetworkStateListener((state) => online(state.isConnected !== false));
  return () => listening.remove();
});
session.onEnd(() => {
  forgetTokens();
  queries.clear();
  void Image.clearDiskCache();
  void Image.clearMemoryCache();
});

/** Reads an address of the API. The address is also its name in the cache. */
export const useGet = <T>(path: string | null) =>
  useQuery({ queryKey: [path], queryFn: ({ signal }) => api.get<T>(path!, signal), enabled: !!path });

/** A list that comes 30 at a time, newest first. `path` already has a "?". */
export function usePages<T extends { id: number }>(path: string | null, key: string) {
  const query = useInfiniteQuery({
    queryKey: [path, 'pages'],
    enabled: !!path,
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => {
      const answer = await api.get<Record<string, T[]>>(path + (pageParam ? `&before=${pageParam}` : ''), signal);
      return answer[key];
    },
    getNextPageParam: (last) => (last.length < 30 ? undefined : last[last.length - 1].id),
  });
  return { ...query, items: query.data?.pages.flat(), more: () => { if (query.hasNextPage && !query.isFetching) void query.fetchNextPage(); } };
}

/** Reads again everything whose address starts like this. */
export const refresh = (...paths: string[]) =>
  Promise.all(paths.map((p) => queries.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith(p) })));

export const useMe = () => {
  const signedIn = useSignedIn();
  return useGet<Me>(signedIn ? '/v1/me' : null);
};
export const activeUnits = (me?: Me) => me?.units.filter((u) => u.status === 'active') ?? [];
export const currentUnit = (me?: Me): MyUnit | undefined => {
  const units = activeUnits(me);
  return units.find((u) => u.unit_id === me?.current_unit_id) ?? units[0];
};
/** The home the app shows. Only used on screens that need one, so it is always there. */
export function useHome() {
  const { data: me } = useMe();
  const home = currentUnit(me);
  const { data: unit } = useGet<Unit>(home ? `/v1/units/${home.unit_id}` : null);
  return { me, home, id: home?.unit_id ?? 0, unit, timezone: unit?.compound.timezone ?? 'Africa/Cairo', staff: home?.relationship === 'driver' || home?.relationship === 'domestic_staff' };
}
export async function switchHome(unitId: number) {
  queries.setQueryData<Me>(['/v1/me'], (me) => me && { ...me, current_unit_id: unitId });
  queries.setQueryData(['/v1/me'], await api.patch<Me>('/v1/me', { current_unit_id: unitId }));
}

export function useErrorText() {
  const t = useT();
  return (error: unknown) =>
    error instanceof ApiError ? (t.errors[error.code] ?? (error.status === 503 ? t.errors.try_again : t.errors.server_error))
    : error instanceof OfflineError ? t.errors.offline : t.errors.server_error;
}

/** For buttons: one tap at a time, says when it is busy, and turns a failure into words. */
export function useAction() {
  const text = useErrorText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);
  async function run<T>(work: () => Promise<T>): Promise<{ value: T } | null> {
    if (running.current) return null;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      const value = await work();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      return { value };
    } catch (e) {
      reportError(e);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(text(e));
      return null;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { busy, error, run, clear: () => setError(null) };
}

export async function signOut() {
  const { forgetPush } = await import('./push');
  await forgetPush();
  await api.post('/v1/auth/sign-out').catch(() => { // offline: this phone forgets it now, and tells the server later
    const token = session.token();
    if (token) leftSession.save(token);
  });
  session.end();
}

let leaving = false;
/** Finishes a sign-out that couldn't reach the server. */
export async function finishSignOut() {
  const token = leftSession.token();
  if (!token || leaving) return;
  leaving = true;
  if (await endSession(token, leftSession.save)) leftSession.forget();
  leaving = false;
}
