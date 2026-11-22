import { useEffect, useSyncExternalStore } from 'react';
import { history } from '@umijs/max';
import { App } from 'antd';
import { unsavedEntries, hasUnsaved, subscribeUnsaved } from './unsaved-registry';
import { formCopy, slotCopy } from './copy';

export function UnsavedNavigation() {
  const { modal, message } = App.useApp();
  const dirty = useSyncExternalStore(subscribeUnsaved, hasUnsaved, () => false);
  useEffect(() => {
    if (!dirty) return;
    let asking = false,
      disposed = false;
    let stopListening = () => {};
    let rearmTimer = 0;
    const arm = () =>
      history.block(async (transition) => {
        if (asking) return;
        const dirty = unsavedEntries();
        if (dirty.some((entry) => !entry.localSlot)) {
          asking = true;
          const ok = await modal.confirm({
            title: formCopy.unsaved,
            content: formCopy.leave,
            okText: formCopy.abandon,
            cancelText: formCopy.keep,
            autoFocusButton: 'cancel',
          });
          asking = false;
          if (!ok || disposed) return;
        }
        const results = dirty.map((entry) => entry.flush());
        if (results.includes(false)) return;
        if (dirty.some((entry) => entry.localSlot)) void message.info(slotCopy.leave);
        unblock();
        // POP retries complete asynchronously; rearm only after history applied it.
        stopListening = history.listen(() => {
          stopListening();
          queueMicrotask(() => {
            if (!disposed && hasUnsaved()) unblock = arm();
          });
        });
        transition.retry();
      });
    let unblock = () => {};
    const beforeUnload = (event: BeforeUnloadEvent) => {
      const dirty = unsavedEntries();
      const results = dirty.map((entry) => entry.flush());
      if (dirty.every((entry) => entry.localSlot) && !results.includes(false)) {
        // Remove history's unconditional prompt before its listener sees this event.
        unblock();
        window.clearTimeout(rearmTimer);
        rearmTimer = window.setTimeout(() => {
          if (!disposed && hasUnsaved()) unblock = arm();
        }, 0);
        return;
      }
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload, true);
    unblock = arm();
    return () => {
      disposed = true;
      unblock();
      stopListening();
      window.clearTimeout(rearmTimer);
      window.removeEventListener('beforeunload', beforeUnload, true);
    };
  }, [modal, message, dirty]);
  return null;
}
