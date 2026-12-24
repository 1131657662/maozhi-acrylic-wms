import { Button, Tabs } from 'antd';
import { useRef, useState } from 'react';
import type { BackupArtifact } from '@wms/contracts';
import { RestoreConfirm } from './restore-confirm';
import { RestoreDetail } from './restore-detail';
import { spacing } from '../../theme/design-tokens';
import { useJobs, activeJob } from './hooks/use-jobs';
import { BackupButton } from './backup-button';
import { DEFAULT_BACKUP_SUBVIEW, isBackupSubview, type BackupSubview } from './backup-subviews';
import { JobsTable } from './jobs-table';
import { ArtifactsTable } from './artifacts-table';
import { RetentionPanel } from './retention-panel';
import { MaintenanceError } from './error-notice';
import { maintenanceCopy as t } from './copy';

/**
 * 备份与恢复：任务、文件、策略拆成页内子视图，默认任务（antd Tabs，键盘可达）。
 * 子视图只是页内状态，不写 URL 参数、不做深链；立即备份与刷新始终在子视图标签上方。
 * 恢复确认、清理确认、恢复报告与异步任务保持原流程。
 */
export function BackupTab() {
  const [restoring, setRestoring] = useState<BackupArtifact | null>(null),
    [reportId, setReportId] = useState<string | null>(null),
    [view, setView] = useState<BackupSubview>(DEFAULT_BACKUP_SUBVIEW);
  const reportTrigger = useRef<HTMLElement | null>(null);
  const openReport = (id: string) => {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      reportTrigger.current = document.activeElement;
    }
    setReportId(id);
  };
  const closeReport = () => {
    setReportId(null);
    // 报告 Drawer 随条件挂载立即卸载，rc-drawer 的 afterClose 回焦不会触发；在此显式回焦「查看报告」。
    const node = reportTrigger.current;
    requestAnimationFrame(() => {
      if (node?.isConnected) node.focus({ preventScroll: true });
    });
    void refreshJobs();
  };
  const {
    data: jobs,
    error: jobsError,
    isLoading: loadingJobs,
    isFetching: fetchingJobs,
    refetch: refreshJobs,
  } = useJobs();
  const running = jobs?.items.some(activeJob) ?? false;
  const unavailable = loadingJobs || !!jobsError;
  const version = jobs?.items.find((job) => job.finishedAt)?.finishedAt ?? '';
  return (
    <div style={{ display: 'grid', gap: spacing[16] }}>
      <div style={{ display: 'flex', gap: spacing[8], alignItems: 'center', flexWrap: 'wrap' }}>
        <BackupButton disabled={unavailable} running={running} />
        <Button loading={fetchingJobs} onClick={() => void refreshJobs()}>
          {t.refresh}
        </Button>
      </div>
      <div data-testid="backup-subviews">
        <Tabs
          size="small"
          activeKey={view}
          onChange={(key) => {
            if (isBackupSubview(key)) setView(key);
          }}
          items={[
            {
              key: 'tasks',
              label: <span data-testid="backup-subview-tasks">{t.subviews.tasks}</span>,
              children: jobsError ? (
                <MaintenanceError error={jobsError} retry={refreshJobs} />
              ) : (
                <JobsTable jobs={jobs?.items ?? []} loading={loadingJobs} showReport={openReport} />
              ),
            },
            {
              key: 'files',
              label: <span data-testid="backup-subview-files">{t.subviews.files}</span>,
              children: (
                <ArtifactsTable version={version} restoreDisabled={unavailable || running} restore={setRestoring} />
              ),
            },
            {
              key: 'policy',
              label: <span data-testid="backup-subview-policy">{t.subviews.policy}</span>,
              children: <RetentionPanel disabled={unavailable || running} />,
            },
          ]}
        />
      </div>
      {restoring && (
        <RestoreConfirm
          key={restoring.id}
          artifact={restoring}
          close={() => setRestoring(null)}
          accepted={(id) => {
            setRestoring(null);
            setReportId(id);
          }}
        />
      )}
      {reportId && (
        <RestoreDetail key={reportId} id={reportId} close={closeReport} />
      )}
    </div>
  );
}
