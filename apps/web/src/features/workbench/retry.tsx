import { createContext, useCallback, useContext, type ReactNode } from 'react';
import { Button } from 'antd';
import { workbenchCopy as copy } from '@wms/contracts';

/**
 * 工作台是单请求快照；区块级「重试」统一重新拉取同一份快照，不新增请求。
 * 键盘/点击重试成功后把焦点落到恢复后的区块容器（`#queue-panel` / `#trend-panel`），不是 BODY。
 */
type RetryResult = Promise<unknown> | void;
type Retry = (target?: unknown) => void;

const RetryContext = createContext<Retry | null>(null);

export function RetryProvider({ retry, children }: { retry: () => RetryResult; children: ReactNode }) {
  const run = useCallback<Retry>(
    (target) => {
      const result = retry();
      if (typeof target !== 'string' || !result || typeof result.then !== 'function') return;
      void result.then(() => {
        requestAnimationFrame(() => document.getElementById(target)?.focus({ preventScroll: true }));
      });
    },
    [retry],
  );
  return <RetryContext.Provider value={run}>{children}</RetryContext.Provider>;
}

export function useRetry() {
  return useContext(RetryContext);
}

export function BlockRetry({ target }: { target?: string }) {
  const retry = useRetry();
  if (!retry) return null;
  return (
    <Button type="link" size="small" className="wb-block-retry" onClick={() => retry(target)}>
      {copy.retry}
    </Button>
  );
}
