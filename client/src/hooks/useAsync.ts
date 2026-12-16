import { useEffect, useState } from "react";

export interface AsyncState<T> {
  data: T | undefined;
  loading: boolean;
  error: Error | undefined;
  reload: () => void;
}

interface InternalState<T> {
  data: T | undefined;
  loading: boolean;
  error: Error | undefined;
}

/**
 * Small fetch-state hook with abort-on-unmount and manual reload.
 * `load` is intentionally not a dependency: deps describe when to refetch.
 */
export function useAsync<T>(load: (signal: AbortSignal) => Promise<T>, deps: readonly unknown[]): AsyncState<T> {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<InternalState<T>>({ data: undefined, loading: true, error: undefined });

  useEffect(() => {
    const controller = new AbortController();
    setState((previous) => ({ data: previous.data, loading: true, error: undefined }));
    load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ data, loading: false, error: undefined });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setState((previous) => ({
            data: previous.data,
            loading: false,
            error: error instanceof Error ? error : new Error(String(error)),
          }));
        }
      },
    );
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version]);

  return {
    data: state.data,
    loading: state.loading,
    error: state.error,
    reload: () => setVersion((value) => value + 1),
  };
}
