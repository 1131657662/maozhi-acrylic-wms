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
    let unblock = arm();
    const beforeUnload = (event: BeforeUnloadEvent) => {
      const dirty = unsavedEntries();
      if (!dirty.length) return;
      const results = dirty.map((entry) => entry.flush());
      if (dirty.every((entry) => entry.localSlot) && !results.includes(false)) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      disposed = true;
      unblock();
      stopListening();
      window.removeEventListener('beforeunload', beforeUnload);
    };
  }, [modal, message, dirty]);
  return null;
}
