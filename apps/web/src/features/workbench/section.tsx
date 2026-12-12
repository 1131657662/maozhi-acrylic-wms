import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Button } from 'antd';
import { Link } from '@umijs/max';
import { workbenchCopy as copy, type WorkbenchBlock } from '@wms/contracts';
import { useRetry } from './retry';

/**
 * 区块外壳：标题 + 内容或失败提示。失败块的重试真正重新拉取快照；
 * 传入 `retryFocusId` 时，恢复数据后把键盘焦点落回该区块容器（P13.8）。
 */
export function Section<T>({
  title,
  block,
  href,
  action,
  id,
  retryFocusId,
  children,
}: {
  title: string;
  block: WorkbenchBlock<T>;
  href?: string;
  action?: string;
  id?: string;
  retryFocusId?: string;
  children: (data: T) => ReactNode;
}) {
  const retry = useRetry();
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    if (!retrying || block.data === null || !retryFocusId) return;
    setRetrying(false);
    document.getElementById(retryFocusId)?.focus();
  }, [retrying, block.data, retryFocusId]);
  const retryBlock = retry
    ? () => {
        setRetrying(true);
        retry();
      }
    : undefined;
  return (
    <section className="wb-panel" id={id} tabIndex={retryFocusId ? -1 : undefined}>
      <header className="wb-heading">
        <h2>{title}</h2>
        {href && <Link to={href}>{action}</Link>}
      </header>
      {block.data !== null ? (
        children(block.data)
      ) : (
        <Alert
          type={block.verification === 'failed' ? 'error' : 'info'}
          title={block.reason ?? copy.failed}
          showIcon
          action={
            block.verification === 'failed' && retryBlock ? (
              <Button size="small" onClick={retryBlock}>
                {copy.retry}
              </Button>
            ) : undefined
          }
        />
      )}
    </section>
  );
}
