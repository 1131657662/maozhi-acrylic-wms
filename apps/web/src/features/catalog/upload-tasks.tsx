import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Drawer, Space, Table, Typography } from 'antd';
import { listTime, type CatalogImportTask } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { EmptyState, StatusTag, type StatusTagType } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { catalogImportCopy as copy, catalogRecoveryCopy as recoveryCopy } from './manage-copy';
import { catalogP24Keys } from './p24-api';

const statusTone: Record<string, StatusTagType> = {
  received: 'processing',
  parsed: 'processing',
  failed: 'error',
  candidate_created: 'success',
};

export function uploadFormatLabel(format: string): string {
  if (format === 'xlsx_v1') return 'XLSX';
  if (format === 'csv_v1') return 'CSV';
  if (format === 'delimited_txt_v1') return '分隔文本 TXT';
  if (format === 'whitespace_txt_v1') return '兼容文本 TXT';
  return '格式待核实';
}

export function uploadScopeLabel(scope: string | null | undefined): string {
  if (scope === 'full') return copy.scopeFull;
  if (scope === 'incremental') return copy.scopeIncremental;
  return copy.scopeRequired;
}

function fieldLabel(field: string | null | undefined): string {
  if (!field) return '—';
  return copy.fieldLabels[field] ?? field;
}

function TaskErrorModal({ task, onClose }: { task: CatalogImportTask | null; onClose: () => void }) {
  return (
    <Drawer
      open={Boolean(task)}
      title={`${recoveryCopy.parseErrorsTitle}${task ? ` · ${task.fileName}` : ''}`}
      onClose={onClose}
      footer={
        <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button onClick={onClose}>{recoveryCopy.confirmCancel ?? '关闭'}</Button>
        </Space>
      }
      size={820}
      styles={{ wrapper: { maxWidth: '100vw' } }}
      destroyOnHidden
    >
      {task && (
        <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
          <Typography.Text type="secondary">{recoveryCopy.parseErrorsHint}</Typography.Text>
          {task.error ? (
            <>
              <Typography.Text type="danger" role="alert">
                {task.error.message}
              </Typography.Text>
              {task.error.errors.length > 0 ? (
                <Table
                  size="small"
                  rowKey={(row, index) => `${row.line ?? 'x'}-${row.column ?? 'x'}-${index}`}
                  pagination={false}
                  dataSource={task.error.errors}
                  scroll={{ x: 720 }}
                  columns={[
                    { title: copy.lineTitle, dataIndex: 'line', width: 80, render: (line) => line ?? '—' },
                    { title: copy.columnTitle, dataIndex: 'column', width: 80, render: (column) => column ?? '—' },
                    { title: copy.fieldTitle, dataIndex: 'field', width: 120, render: fieldLabel },
                    { title: copy.rawTitle, dataIndex: 'raw', render: (raw) => raw ?? '—' },
                    { title: copy.reasonTitle, dataIndex: 'reason' },
                  ]}
                />
              ) : (
                <EmptyState description={recoveryCopy.noParseErrors} />
              )}
              {task.error.truncated && (
                <Typography.Text type="secondary">{recoveryCopy.parseErrorsTitle}</Typography.Text>
              )}
            </>
          ) : (
            <EmptyState description={recoveryCopy.noParseErrors} />
          )}
        </Space>
      )}
    </Drawer>
  );
}

/**
 * 上传/解析任务（持久化，失败/中断可查）：仅显示业务中文与原因；不显示任务 UUID。
 * 解析失败保留原文件/行号/列/原因，修复后重新上传，不替换原目录与已有候选。
 */
export function UploadTasks({ ownerCode }: { ownerCode: string }) {
  const [errorTask, setErrorTask] = useState<CatalogImportTask | null>(null);
  const tasks = useQuery({
    ...catalogP24Keys.uploads(ownerCode),
    enabled: Boolean(ownerCode),
  });
  if (!ownerCode) return <EmptyState description={copy.ownerRequired} />;
  return (
    <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
      {tasks.error && (
        <RequestError
          type="error"
          error={tasks.error}
          action={<Button onClick={() => void tasks.refetch()}>{copy.retryTasks}</Button>}
        />
      )}
      <Table<CatalogImportTask>
        data-testid="catalog-upload-tasks"
        rowKey="taskId"
        size="small"
        loading={tasks.isLoading}
        dataSource={tasks.data?.items ?? []}
        pagination={false}
        scroll={{ x: 880 }}
        locale={{ emptyText: tasks.isLoading ? ' ' : <EmptyState description={recoveryCopy.noTasks} /> }}
        columns={[
          { title: copy.taskFileName, dataIndex: 'fileName', width: 200 },
          { title: copy.taskFormat, dataIndex: 'format', width: 110, render: uploadFormatLabel },
          { title: copy.taskScope, dataIndex: 'importScope', width: 110, render: uploadScopeLabel },
          {
            title: copy.taskStatus,
            dataIndex: 'status',
            width: 120,
            render: (status: string) => (
              <StatusTag
                status={recoveryCopy.taskStatus[status] ?? '状态待核实'}
                type={statusTone[status] ?? 'default'}
              />
            ),
          },
          {
            title: copy.taskCreatedAt,
            dataIndex: 'createdAt',
            width: 170,
            render: (value: string) => listTime(value),
          },
          {
            title: copy.taskAction,
            width: 150,
            render: (_, task) =>
              task.error || task.status === 'failed' ? (
                <Button size="small" onClick={() => setErrorTask(task)}>
                  {recoveryCopy.openTask}
                </Button>
              ) : (
                <Typography.Text type="secondary">{task.versionId ? recoveryCopy.resume('候选') : '—'}</Typography.Text>
              ),
          },
        ]}
      />
      <TaskErrorModal task={errorTask} onClose={() => setErrorTask(null)} />
    </Space>
  );
}
