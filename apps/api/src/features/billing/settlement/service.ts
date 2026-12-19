import { billingSettlementPreviewSchema } from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { calculateBilling } from '../calc/engine.ts';
import { ownerSettingsOf } from '../config/read.ts';
import { AppError } from '../../../shared/errors.ts';
import { billingNow } from '../clock.ts';
import { isoOf } from '../guards.ts';

export async function previewBilling(db: Database, raw: unknown) {
  const input = billingSettlementPreviewSchema.parse(raw);
  if (input.toMonth < input.fromMonth)
    throw new AppError('BILLING_RANGE_INVALID', '结束月份不能早于开始月份', 422);
  const settingsRow = await db.get('SELECT * FROM billing_owner_settings WHERE owner_code=?', [input.ownerCode]);
  const settings = ownerSettingsOf(input.ownerCode, settingsRow);
  const algorithm = (input.algorithm ?? settings.defaultAlgorithm) as 'tonnage' | 'model';
  const precision = input.precision ?? settings.precision;
  const roundingScope = (input.roundingScope ?? settings.roundingScope) as 'split' | 'merge';
  const calc = await calculateBilling(db, {
    ownerCode: input.ownerCode, fromMonth: input.fromMonth, toMonth: input.toMonth,
    algorithm, precision, roundingScope,
  });
  const selected = calc.selected;
  const variants = calc.variants;
  return {
    ownerCode: input.ownerCode, ownerName: calc.ownerName, fromMonth: input.fromMonth, toMonth: input.toMonth,
    algorithm, precision, roundingScope, canConfirm: selected.canConfirm, previewDigest: selected.digest,
    generatedAt: isoOf(billingNow().toISOString()), anomalies: selected.anomalies,
    baselineStatus: calc.baselineStatus, summary: selected.summary, lines: selected.lines,
    invoices: selected.invoices, totals: selected.totals, selected, variants,
    separateReminders: selected.separateReminders,
  };
}
