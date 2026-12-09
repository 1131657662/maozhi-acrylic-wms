import { createContext, useContext, type ReactNode } from 'react';
import { Button } from 'antd';
import { workbenchCopy as copy } from '@wms/contracts';

/** 工作台是单请求快照；区块级「重试」统一重新拉取同一份快照，不新增请求。 */
const RetryContext = createContext<(() => void) | null>(null);

export function RetryProvider({ retry, children }: { retry: () => void; children: ReactNode }) {
  return <RetryContext.Provider value={retry}>{children}</RetryContext.Provider>;
}

export function useRetry() {
  return useContext(RetryContext);
}

export function BlockRetry() {
  const retry = useRetry();
  if (!retry) return null;
  return (
    <Button type="link" size="small" className="wb-block-retry" onClick={retry}>
      {copy.retry}
    </Button>
  );
}
