import {
  accountingPeriodDetailSchema,
  accountingPeriodReopenInputSchema,
  accountingPeriodText,
  type AccountingPeriodDetail,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { lockInventoryWriter } from '../inventory/operation.ts';
import { assertCloseable } from './period.ts';
import { accountingPeriodColumns, accountingPeriodRow, readAccountingPeriod, type AccountingPeriodRow } from './read.ts';
import { readPendingDocuments } from './pending.ts';
import { createPeriodSnapshot } from './snapshot.ts';

interface CloseCommand {
  period: string;
  key: string;
  actor: Actor;
}
interface ReopenCommand extends CloseCommand {
  input: unknown;
}
const CLOSE_SCOPE = 'accounting-period.close';
const REOPEN_SCOPE = 'accounting-period.reopen';

/**
 * 硬关账：同一事务内锁定库存写者 → 统计待确认入/出库 → 冻结按仓/货主/商品的包吨快照 → 写 closed 与审计。
 * 有 pending 时 422 返回单号/数量并拒绝；已关账 409（幂等键重放返回原结果）。
 */
export async function closeAccountingPeriod(db: Database, command: CloseCommand): Promise<AccountingPeriodDetail> {
  const { period, key, actor } = command;
  assertCloseable(period);
  return db.transaction(async (tx) => {
    await lockInventoryWriter(tx);
    const payload = { period };
    const replay = await replayCommand(tx, CLOSE_SCOPE, key, payload, actor, accountingPeriodDetailSchema);
    if (replay) return replay;
    const at = await databaseNow(tx);
    const row = await lockPeriod(tx, period);
    if (row?.status === 'closed')
      throw new AppError('ACCOUNTING_PERIOD_ALREADY_CLOSED', accountingPeriodText.alreadyClosed, 409, {
        period,
        version: row.version,
      });
    const pending = await readPendingDocuments(tx, period);
    // P5-2：只有 unposted（本月已发生待入账）阻断；carryover（余量待提）只进提示与审计摘要。
    if (pending.unposted.total > 0)
      throw new AppError('ACCOUNTING_PERIOD_HAS_PENDING', accountingPeriodText.pending, 422, { period, pending });
    const version = (row?.version ?? 0) + 1;
    if (!row)
      await tx.run('INSERT INTO accounting_periods(period,status,version,created_at,updated_at) VALUES(?,?,?,?,?)', [
        period,
        'open',
        0,
        at,
        at,
      ]);
    const snapshot = await createPeriodSnapshot(tx, { period, version, at, actor });
    await tx.run("UPDATE accounting_periods SET status='closed',closed_at=?,closed_by=?,version=?,updated_at=? WHERE period=?", [
      at,
      actor.username,
      version,
      at,
      period,
    ]);
    await audit(tx, actor, {
      action: 'accounting-period.close',
      targetId: period,
      before: { period, status: row?.status ?? 'open', version: row?.version ?? 0 },
      after: {
        period,
        status: 'closed',
        version,
        snapshotVersion: snapshot.version,
        lineCount: snapshot.lineCount,
        totalPackages: snapshot.totalPackages,
        totalWeightGrams: snapshot.totalWeightGrams,
        carryover: {
          count: pending.carryover.count,
          packages: pending.carryover.packages,
          weightGrams: pending.carryover.weightGrams,
        },
      },
    });
    const detail = await readAccountingPeriod(tx, period);
    await saveCommand(tx, CLOSE_SCOPE, key, payload, actor, detail);
    return detail;
  });
}

/**
 * 重开：仅当前登录管理员（当前单用户）显式原因 + 二次确认；写 open、清空关账时间与操作人，
 * **保留** version 与历史快照作为重述证据；已开启 409（幂等键重放返回原结果）。
 */
export async function reopenAccountingPeriod(db: Database, command: ReopenCommand): Promise<AccountingPeriodDetail> {
  const { period, key, actor } = command;
  const input = accountingPeriodReopenInputSchema.parse(command.input);
  return db.transaction(async (tx) => {
    await lockInventoryWriter(tx);
    const payload = { period, reason: input.reason };
    const replay = await replayCommand(tx, REOPEN_SCOPE, key, payload, actor, accountingPeriodDetailSchema);
    if (replay) return replay;
    const row = await lockPeriod(tx, period);
    if (!row || row.status !== 'closed')
      throw new AppError('ACCOUNTING_PERIOD_NOT_CLOSED', accountingPeriodText.notClosed, 409, { period });
    const at = await databaseNow(tx);
    await tx.run(
      "UPDATE accounting_periods SET status='open',closed_at=NULL,closed_by=NULL,reopened_at=?,reopened_by=?,reopen_reason=?,updated_at=? WHERE period=?",
      [at, actor.username, input.reason, at, period],
    );
    await audit(tx, actor, {
      action: 'accounting-period.reopen',
      targetId: period,
      before: { period, status: 'closed', version: row.version },
      after: { period, status: 'open', version: row.version, reason: input.reason },
    });
    const detail = await readAccountingPeriod(tx, period);
    await saveCommand(tx, REOPEN_SCOPE, key, payload, actor, detail);
    return detail;
  });
}

async function lockPeriod(db: Database, period: string): Promise<AccountingPeriodRow | undefined> {
  return accountingPeriodRow(
    await db.get(`SELECT ${accountingPeriodColumns} FROM accounting_periods WHERE period=? FOR UPDATE`, [period]),
  );
}

async function databaseNow(db: Database): Promise<string> {
  return String((await db.get('SELECT UTC_TIMESTAMP(3) AS at'))?.at);
}
