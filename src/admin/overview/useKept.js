import { useCallback, useEffect, useRef, useState } from 'react';
import { lastAnswer, rememberedFetch } from '../api';

/**
 * Reads one address. What was read in the last five minutes shows at once (kept in memory only) while the new answer is on its way.
 * Returns { data, error, loading, at, reload }: `at` is when the shown answer was received.
 */
export function useKept(path, onLogout) {
  const first = path ? lastAnswer(path) : null;
  const [state, setState] = useState({ path, data: first?.v.data ?? null, at: first?.t ?? null, error: '', loading: true });
  const turn = useRef(0);
  const load = useCallback((refresh) => {
    if (!path) return;
    const mine = ++turn.current;
    const old = lastAnswer(path);
    setState((s) => ({ path, data: old?.v.data ?? (s.path === path ? s.data : null), at: old?.t ?? null, error: '', loading: true }));
    rememberedFetch(path, onLogout, refresh && `${path}${path.includes('?') ? '&' : '?'}refresh=1`).then((res) => {
      if (mine !== turn.current) return;
      setState((s) => (res?.success ? { path, data: res.data, at: Date.now(), error: '', loading: false }
        : { ...s, loading: false, error: res?.error?.message || res?.message || 'This could not be loaded.' }));
    }).catch((e) => { if (mine === turn.current) setState((s) => ({ ...s, loading: false, error: e.message })); });
  }, [path, onLogout]);
  useEffect(() => { load(); return () => { turn.current += 1; }; }, [load]);
  return { ...state, reload: load };
}
