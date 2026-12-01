import { auditContext } from './context.ts';
import { auditObject, auditCode } from './input-summary.ts';
import { auditAction } from '@wms/contracts';

export interface AuditEntry {
  action: string;
  targetId: string;
  before: unknown;
  after: unknown;
}
export function eventMetadata(entry: AuditEntry) {
  const before = auditObject(entry.before),
    after = auditObject(entry.after);
  const value = { ...before, ...after };
  const context = auditContext.getStore();
  const kind = entry.action.startsWith('master.')
    ? `master.${entry.targetId.split(':')[0]}`
    : auditAction(entry.action).kind;
  const result = [
    'export.failed',
    'maintenance.backup.failed',
    'maintenance.restore.failed',
    'maintenance.restore.import.failed',
  ].includes(entry.action)
    ? 'failed'
    : entry.action === 'export.cancelled'
      ? 'cancelled'
      : 'success';
  return {
    kind: context?.targetId === entry.targetId ? context.targetKind : kind,
    number:
      auditCode(value.receiptNo) ??
      auditCode(value.orderNo) ??
      auditCode(value.number) ??
      auditCode(value.code) ??
      auditCode(value.period) ??
      auditCode(value.username),
    result,
    effect: result === 'success' ? 'applied' : 'not_applied',
  };
}
