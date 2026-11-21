import { useState } from 'react';
import type { ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Dropdown, Flex, Skeleton } from 'antd';
import type { CorrectionTarget, DateCorrectionHistory } from '@wms/contracts';
import { notifyError } from '../../api/error-events';
import { RequestError } from '../../components/RequestError';
import { dateCorrectionKeys } from './keys';
import { DateHistory } from './history';
import { DateCorrectionDrawer } from './drawer';
import { dateCorrectionCopy as text } from './copy';

export function DateCorrectionPanel({
  target,
  readOnly = false,
  collapseEmpty = false,
  renderHistory,
}: {
  target: CorrectionTarget;
  readOnly?: boolean;
  collapseEmpty?: boolean;
  renderHistory?: (data: DateCorrectionHistory | undefined, content: ReactNode) => ReactNode;
}) {
  const client = useQueryClient(),
    query = useQuery(dateCorrectionKeys.history(target.kind, target.id));
  const [snapshot, setSnapshot] = useState<DateCorrectionHistory | null>(null);
  const [opening, setOpening] = useState(false);
  async function open() {
    setOpening(true);
    try {
      const current = await client.fetchQuery({ ...dateCorrectionKeys.history(target.kind, target.id), staleTime: 0 });
      if (!current.allowed) throw new Error(current.blockedReason ?? text.unavailable);
      setSnapshot(current);
    } catch (error) {
      notifyError(error);
    } finally {
      setOpening(false);
    }
  }
  const feedback = query.isLoading ? (
    <div role="status" aria-label={text.loading}>
      <Skeleton active />
    </div>
  ) : query.error || !query.data ? (
    <RequestError
      type="error"
      error={query.error}
      action={<Button onClick={() => void query.refetch()}>{text.retry}</Button>}
    />
  ) : null;
  if (feedback || !query.data)
    return renderHistory ? (
      <div data-testid="date-correction-panel">{renderHistory(undefined, feedback)}</div>
    ) : (
      feedback
    );
  const action = !readOnly && query.data.allowed && (
    <Dropdown trigger={['click']} menu={{ items: [{ key: 'date', label: text.edit, onClick: () => void open() }] }}>
      <Button loading={opening}>{text.more}</Button>
    </Dropdown>
  );
  const drawer = snapshot && (
    <DateCorrectionDrawer target={target} initial={snapshot} onClose={() => setSnapshot(null)} />
  );
  if (renderHistory)
    return (
      <div data-testid="date-correction-panel">
        {renderHistory(
          query.data,
          <>
            <DateHistory data={query.data} />
            {!readOnly && query.data.allowed && (
              <Button size="small" loading={opening} onClick={() => void open()}>
                {text.edit}
              </Button>
            )}
          </>,
        )}
        {drawer}
      </div>
    );
  if (collapseEmpty && !query.data.records.length)
    return (
      <Flex gap="small" align="start" data-testid="date-correction-panel">
        <div style={{ flex: 1 }}>
          <DateHistory data={query.data} label={text.title} />
        </div>
        {action}
        {drawer}
      </Flex>
    );
  return (
    <Card title={text.title} data-testid="date-correction-panel" extra={action}>
      <DateHistory data={query.data} />
      {drawer}
    </Card>
  );
}
