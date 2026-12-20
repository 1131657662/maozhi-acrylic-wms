import { useState } from 'react';
import { App } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import type { PrintSubmitResult } from './api';
import { triggerBlobDownload } from './api';
import { printCopy } from './copy';
import { printKeys } from './keys';

/**
 * 打印/导出模板提交后的统一反馈：
 * 同步 200 直接下载文件并提示任务号；异步 202 打开进度窗（后台继续，记录保留）。
 */
export function usePrintLauncher() {
  const { message } = App.useApp();
  const client = useQueryClient();
  const [progressJobId, setProgressJobId] = useState<string | null>(null);

  function handleResult(result: PrintSubmitResult, syncMessage?: (jobNo: string) => string): void {
    void client.invalidateQueries({ queryKey: printKeys._def });
    if (result.kind === 'file') {
      triggerBlobDownload(result.blob, result.fileName);
      message.success((syncMessage ?? printCopy.panel.syncDone)(result.jobNo || '—'));
      return;
    }
    setProgressJobId(result.accepted.jobId);
    message.info(printCopy.panel.asyncStarted);
  }

  return {
    progressJobId,
    setProgressJobId,
    handleResult,
    closeProgress: () => setProgressJobId(null),
  };
}
