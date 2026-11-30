import { useRef, useState } from 'react';
import { SUBMIT_LOCK_MS, formCopy } from './copy';

// Every entry point for one action shares this synchronous gate, including dialogs.
// `lockMs` 是动作开始后的最短 busy 窗口（默认 500ms，用于防连点）；对「动作结束后应立即可再次操作」
// 的交互（如批量粘贴的检查/失败重试）传 0，让 busy 只跟随动作本身，避免锁窗吞掉合法点击。
export function useSubmitLock({ lockMs = SUBMIT_LOCK_MS }: { lockMs?: number } = {}) {
  const active = useRef<Promise<unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  function run<T>(action: () => Promise<T>): Promise<T | undefined> {
    if (active.current) return active.current.then(() => undefined);
    const start = performance.now();
    setBusy(true);
    const task = Promise.resolve()
      .then(action)
      .finally(async () => {
        const remaining = lockMs - (performance.now() - start);
        if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
        active.current = null;
        setBusy(false);
      });
    active.current = task;
    return task;
  }
  return {
    run,
    busy,
    button: { loading: busy, disabled: busy },
    text: (label: string) => (busy ? formCopy.submitting : label),
  };
}
