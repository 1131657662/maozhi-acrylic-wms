import { useState } from 'react';
import { App } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import { printCopy } from './copy';
import { printErrorText } from './errors';
import { cancelPrintJob, downloadPrintJobFile, retryPrintJob } from './api';
import { printKeys } from './keys';

/** 记录页/进度窗共用的任务动作：重试（复用原任务）、取消、下载；失败统一显示中文原因。 */
export function usePrintJobControls() {
  const client = useQueryClient();
  const { message } = App.useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const refresh = () => client.invalidateQueries({ queryKey: printKeys._def });

  async function retry(jobId: string): Promise<boolean> {
    setBusy(`retry:${jobId}`);
    try {
      await retryPrintJob(jobId, crypto.randomUUID());
      message.success(printCopy.records.retryDone);
      await refresh();
      return true;
    } catch (error) {
      message.error(printErrorText(error));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function cancel(jobId: string): Promise<boolean> {
    setBusy(`cancel:${jobId}`);
    try {
      await cancelPrintJob(jobId, crypto.randomUUID());
      message.success(printCopy.records.cancelled);
      await refresh();
      return true;
    } catch (error) {
      message.error(printErrorText(error));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function download(jobId: string): Promise<void> {
    setBusy(`download:${jobId}`);
    try {
      await downloadPrintJobFile(jobId);
    } catch (error) {
      message.error(printErrorText(error));
    } finally {
      setBusy(null);
    }
  }

  return { busy, retry, cancel, download };
}
