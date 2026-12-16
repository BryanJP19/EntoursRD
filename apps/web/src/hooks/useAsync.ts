import { useCallback, useEffect, useState } from 'react';

/** Carga de datos con estados de carga y error. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data: T | null; error: Error | null; loading: boolean }>({ data: null, error: null, loading: true });
  const run = useCallback(fn, deps); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    run()
      .then((data) => alive && setState({ data, error: null, loading: false }))
      .catch((error: Error) => alive && setState({ data: null, error, loading: false }));
    return () => {
      alive = false;
    };
  }, [run]);

  useEffect(() => load(), [load]);
  return { ...state, reload: load };
}
