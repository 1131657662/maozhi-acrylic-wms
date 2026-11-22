import { useLayoutEffect, useMemo, useSyncExternalStore } from 'react';
import type { FormInstance } from 'antd';
import { useSession } from '../../features/auth/use-session';
import { DocumentDraftSession } from './document-draft-session';
import { slotKeys, type DocumentKind } from './document-slot';

export function useDocumentDraft(form: FormInstance, kind: DocumentKind, sourceNo?: string) {
  const username = useSession().data?.username;
  const session = useMemo(
    () => new DocumentDraftSession(form, username ? slotKeys(username, kind) : null, sourceNo),
    [form, username, kind, sourceNo],
  );
  useLayoutEffect(() => session.connect(), [session]);
  const view = useSyncExternalStore(session.subscribe, session.snapshot);
  return { session, view, ready: Boolean(username), change: session.change, saved: session.submitted };
}
export type NewDocumentDraft = ReturnType<typeof useDocumentDraft>;
