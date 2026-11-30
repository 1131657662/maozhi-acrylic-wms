import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { ExportKind } from '@wms/contracts';
import { getPreferenceStore } from './store';
import { useReadPreferences } from './use-read-preferences';
import { useSavePreferences } from './use-save-preferences';

export function usePreferences(identity: string, kind: ExportKind) {
  const store = useMemo(() => getPreferenceStore(identity, kind), [identity, kind]);
  const { columns } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const { data: preferences, isFetchedAfterMount: fetched, isError: failed } = useReadPreferences(identity, kind);
  const savePreferences = useSavePreferences(kind);
  // Ready one commit after the read settles, so the store has already applied the saved columns.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    if (identity === 'anonymous' || fetched) setHydrated(true);
  }, [identity, fetched]);
  useEffect(
    () => (identity === 'anonymous' ? undefined : store.connect(savePreferences)),
    [store, savePreferences, identity],
  );
  useEffect(() => {
    if (fetched) store.received(failed ? undefined : preferences?.record, preferences?.revision ?? store.revision);
  }, [store, preferences, fetched, failed]);
  return {
    saved: columns,
    read: () => store.getSnapshot().columns,
    subscribe: store.subscribe,
    resize: store.resize,
    change: store.change,
    reset: () => store.change({}, true),
    /** True once the saved column layout has settled; skeletons must not render columns before it. */
    ready: hydrated,
  };
}
