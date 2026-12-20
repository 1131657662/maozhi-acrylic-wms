import { useLayoutEffect, useMemo, useRef, useSyncExternalStore, type FocusEvent } from 'react';
import type { FormInstance } from 'antd';
import { useSession } from '../../features/auth/use-session';
import { DocumentDraftSession } from './document-draft-session';
import { slotKeys, type DocumentKind } from './document-slot';

export function useDocumentDraft(
  form: FormInstance,
  kind: DocumentKind,
  sourceNo?: string,
  /** 清空草稿（放弃草稿/重新开始/建单成功）时同步清除未决提交身份。 */
  onDiscard?: () => void,
) {
  const username = useSession().data?.username;
  const discardRef = useRef(onDiscard);
  discardRef.current = onDiscard;
  const session = useMemo(
    () =>
      new DocumentDraftSession(form, username ? slotKeys(username, kind) : null, sourceNo, () => {
        discardRef.current?.();
      }),
    [form, username, kind, sourceNo],
  );
  useLayoutEffect(() => session.connect(), [session]);
  const view = useSyncExternalStore(session.subscribe, session.snapshot);
  const blur = (event: FocusEvent) => {
    if (event.relatedTarget instanceof Element && event.relatedTarget.closest('[data-load-document-draft]')) return;
    session.flush();
  };
  return { session, view, blur, ready: Boolean(username), change: session.change, saved: session.submitted };
}
export type NewDocumentDraft = ReturnType<typeof useDocumentDraft>;
