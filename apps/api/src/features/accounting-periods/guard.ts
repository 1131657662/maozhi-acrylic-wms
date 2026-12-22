import { periodOf } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';

/**
 * P3-0d 关账后写入守卫。
 *
 * 所有会新增或移动 `stock_journal.effective_date` 的入口，都必须在**同一事务**里对目标期间行
 * `SELECT ... FOR UPDATE` 再校验状态；关账本身也锁同一期间行并完成快照，因此：
 * - 写入先拿到期间锁 → 关账等它提交后才统计 pending/生成快照，快照不会漏掉这笔；
 * - 关账先拿到期间锁 → 写入等关账提交后看到 closed，返回 409。
 * 仅先查 status 再写会留下「查完到写之间关账」的窗口，故禁止那种写法。
 *
 * 期间行不存在 = 该月从未关账，视为开启；锁定缺失行同时挡住并发关账的插入。
 * 多期间操作（撤销/日期更正/更正）按期间升序加锁，避免死锁。
 */
export async function assertPeriodsOpen(db: Database, dates: readonly (string | null | undefined)[]): Promise<void> {
  for (const period of periodsOfDates(dates)) await assertPeriodOpen(db, period);
}

export async function assertPeriodOpen(db: Database, period: string): Promise<void> {
  const row = await db.get('SELECT status FROM accounting_periods WHERE period=? FOR UPDATE', [period]);
  if (row?.status === 'closed')
    throw new AppError(
      'PERIOD_CLOSED',
      `所属月份 ${period} 已关账，本次操作未执行。确需补记，请联系管理员核实处理。`,
      409,
      { period },
    );
}

/** 归属日 → 唯一期间（升序）。空值/非法值不参与（归属日由服务层保证为 YYYY-MM-DD）。 */
export function periodsOfDates(dates: readonly (string | null | undefined)[]): string[] {
  return [
    ...new Set(
      dates
        .filter((date): date is string => typeof date === 'string' && date.length >= 7)
        .map((date) => periodOf(date)),
    ),
  ].sort();
}
