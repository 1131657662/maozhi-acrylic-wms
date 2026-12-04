import { useState } from 'react';
import { Alert, App, Button, Select, Space, Typography } from 'antd';
import type { BucketSwitchRun } from '@wms/contracts';
import { RequestError } from '../../../components/RequestError';
import { spacing } from '../../../theme/design-tokens';
import { AbortSwitchModal } from './abort-modal';
import { BUCKET_SWITCH_UI, switchCopy as t } from './copy';
import { switchUnsupported } from './error-text';
import { PromoteSwitchModal } from './promote-modal';
import { ReconcileModal } from './reconcile-modal';
import { RetrySwitchDrawer } from './retry-drawer';
import { RunDetailModal } from './run-detail-modal';
import { RunTable } from './run-table';
import { useSwitchRuns } from './use-switch';

type ModalState = { kind: 'detail' | 'reconcile' | 'promote' | 'abort' | 'retry'; run: BucketSwitchRun } | undefined;

/** 切换运行列表：状态筛选、分页与运行操作（详情/对账/提升/中止/接管）。 */
export function SwitchRunSection() {
  const { message } = App.useApp();
  const [status, setStatus] = useState<string | undefined>();
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<ModalState>();
  const runs = useSwitchRuns({ status, page, pageSize: BUCKET_SWITCH_UI.runPageSize });
  const open = (run: BucketSwitchRun, kind: Exclude<ModalState, undefined>['kind']) => setModal({ kind, run });
  const close = () => setModal(undefined);
  const retry = () => void runs.refetch();
  return (
    <section style={{ display: 'grid', gap: spacing[8] }}>
      <Space style={{ justifyContent: 'space-between', width: '100%' }}>
        <div>
          <Typography.Title level={5} style={{ margin: 0 }}>
            {t.runsTitle}
          </Typography.Title>
          <Typography.Text type="secondary">{t.runsHint}</Typography.Text>
        </div>
        <Button onClick={retry} loading={runs.isFetching}>
          {t.refresh}
        </Button>
      </Space>
      <Space wrap>
        <Select<string>
          aria-label={t.runFilter}
          style={{ width: 180 }}
          allowClear
          placeholder={t.allStatuses}
          value={status}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
          options={Object.entries(t.status).map(([value, label]) => ({ value, label }))}
        />
      </Space>
      {runs.error && switchUnsupported(runs.error) ? (
        <Alert
          type="warning"
          showIcon
          title={t.unsupported}
          action={
            <Button onClick={retry} loading={runs.isFetching}>
              {t.refresh}
            </Button>
          }
        />
      ) : runs.error ? (
        <RequestError error={runs.error} retry={retry} />
      ) : (
        <RunTable
          runs={runs.data?.items ?? []}
          loading={runs.isLoading}
          actions={{
            detail: (run) => open(run, 'detail'),
            reconcile: (run) => open(run, 'reconcile'),
            promote: (run) => open(run, 'promote'),
            abort: (run) => open(run, 'abort'),
            retry: (run) => open(run, 'retry'),
          }}
        />
      )}
      <Space style={{ justifyContent: 'space-between', width: '100%' }}>
        <Typography.Text type="secondary">
          {runs.data ? t.pageHint(runs.data.page, runs.data.pageSize, runs.data.total) : t.dash}
        </Typography.Text>
        <Space>
          <Button disabled={page <= 1 || runs.isFetching} onClick={() => setPage(page - 1)}>
            {t.prev}
          </Button>
          <Button
            disabled={!runs.data || page * runs.data.pageSize >= runs.data.total || runs.isFetching}
            onClick={() => setPage(page + 1)}
          >
            {t.next}
          </Button>
        </Space>
      </Space>
      {modal?.kind === 'detail' && <RunDetailModal run={modal.run} close={close} />}
      {modal?.kind === 'reconcile' && <ReconcileModal run={modal.run} close={close} />}
      {modal?.kind === 'promote' && (
        <PromoteSwitchModal
          run={modal.run}
          close={close}
          done={(run) => {
            void message.success(t.promote.done(run.productName));
            close();
          }}
        />
      )}
      {modal?.kind === 'abort' && (
        <AbortSwitchModal
          run={modal.run}
          close={close}
          done={(run) => {
            void message.success(t.abort.done(run.productName));
            close();
          }}
        />
      )}
      {modal?.kind === 'retry' && <RetrySwitchDrawer run={modal.run} close={close} done={close} />}
    </section>
  );
}
