import { useDeferredValue } from 'react';
import { useSearchParams } from 'react-router';

/** Filters live in the address, so going back, opening again and links from other pages keep them. */
export function useAddress() {
  const [search, setSearch] = useSearchParams();
  const set = (change: Record<string, string | number | null | undefined>, replace = true) => {
    // From the address itself: the page can be a moment behind it, and a second quick change would undo the first
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(change)) if (v) next.set(k, String(v)); else next.delete(k);
    setSearch(next, { replace });
  };
  const pick = <T extends string>(name: string, options: readonly T[]) => options.find((o) => o === search.get(name)) ?? options[0];
  const q = search.get('q') ?? '';
  return { q, late: useDeferredValue(q.trim()), pick, set, number: (name: string) => Number(search.get(name)) || null, text: (name: string) => search.get(name) };
}
/** `?a=1&b=2` without the empty ones. */
export const queryOf = (values: Record<string, string | number | null | undefined>) => '?' + new URLSearchParams(Object.entries(values).filter(([, v]) => v).map(([k, v]) => [k, String(v)])).toString();
