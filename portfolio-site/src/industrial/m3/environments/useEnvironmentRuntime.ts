import { useCallback, useEffect, useMemo, useState } from "react";
import { EnvironmentLoader, type EnvironmentSession } from "./loader";
import { createDefaultEnvironmentRegistry, type EnvironmentRegistry } from "./registry";
import type { EnvironmentEvent } from "./types";

export interface EnvironmentRuntimeState {
  status: "loading" | "ready" | "error";
  id: string;
  session: EnvironmentSession | null;
  error: string | null;
}

export function useEnvironmentRuntime(
  initialId = "industrial-block",
  suppliedRegistry?: EnvironmentRegistry,
) {
  const registry = useMemo(
    () => suppliedRegistry ?? createDefaultEnvironmentRegistry(),
    [suppliedRegistry],
  );
  const loader = useMemo(() => new EnvironmentLoader(registry), [registry]);
  const [state, setState] = useState<EnvironmentRuntimeState>({
    status: "loading", id: initialId, session: null, error: null,
  });
  const [lastEvent, setLastEvent] = useState<EnvironmentEvent | null>(null);
  const select = useCallback(async (id: string) => {
    setState({ status: "loading", id, session: null, error: null });
    try {
      const session = await loader.switchTo(id);
      if (session) setState({ status: "ready", id, session, error: null });
    } catch (error) {
      setState({ status: "error", id, session: null,
        error: error instanceof Error ? error.message : String(error) });
    }
  }, [loader]);
  useEffect(() => {
    const unsubscribe = loader.subscribe(setLastEvent);
    void select(initialId);
    return () => { unsubscribe(); loader.dispose(); };
    // Switching initialId after mount is supported via select(), not prop updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loader]);
  return { state, select, registry, lastEvent, loader };
}
