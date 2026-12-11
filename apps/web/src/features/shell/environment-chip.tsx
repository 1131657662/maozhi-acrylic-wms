import { SafetyCertificateOutlined, WarningOutlined } from '@ant-design/icons';
import { shellCopy } from './copy';
import './environment-chip.css';

const LOCAL_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/**
 * P12-6 topbar environment chip (WEB_SHELL_REVIEW §6.1): 本地验证 on loopback, 生产 elsewhere.
 * Uses the hostname only as a local/production signal; the address, database name and token are never shown.
 */
export function isLocalVerification(hostname?: string): boolean {
  const host = hostname ?? (typeof window === 'undefined' ? undefined : window.location.hostname);
  return host ? LOCAL_HOSTNAMES.has(host) : true;
}

export function EnvironmentChip() {
  const local = isLocalVerification();
  return (
    <span
      className={`shell-environment-chip ${local ? 'shell-environment-local' : 'shell-environment-production'}`}
      data-testid="shell-environment"
      aria-label={`当前环境：${local ? shellCopy.environmentLocal : shellCopy.environmentProduction}`}
    >
      {local ? <WarningOutlined aria-hidden /> : <SafetyCertificateOutlined aria-hidden />}
      <span>{local ? shellCopy.environmentLocal : shellCopy.environmentProduction}</span>
    </span>
  );
}
