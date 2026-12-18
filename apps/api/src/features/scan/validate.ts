import type { FactInput, Detail } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { ensure } from '../../shared/errors.ts';

/** 事实正文基础校验：扫码时间合理、本单内同条码不重复（去重沿用本单本趟同包规则）。 */
export async function validateFact(db: Database, plan: Detail, fact: FactInput): Promise<void> {
  ensure(Date.parse(fact.scannedAt) < Date.now() + 7 * 86400000, 'INVALID_SCAN_TIME', '扫码时间超出允许的未来时间范围');
  ensure(
    !(await db.get('SELECT id FROM scan_facts WHERE plan_id=? AND barcode=?', [plan.id, fact.barcode])),
    'DUPLICATE_BARCODE',
    '已录入',
  );
}
