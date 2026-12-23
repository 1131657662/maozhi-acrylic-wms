import { saveReadingSchema, stocktakeLineSchema, type SaveReading } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { gramsToDecimal } from '../../db/weight.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError, ensure } from '../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { assertStocktakeOwnerUnique } from './owner-guard.ts';
import { lockCounting } from './window.ts';
import { getStocktake, lineSelect, reading } from './read-model.ts';
import { isBlindHidden, publicLine } from './visibility.ts';
import { validateEstimatedWeight } from './weight-source.ts';

interface ReadingCommand {
  id: string;
  productCode: string;
  input: SaveReading;
  key: string;
  actor: Actor;
}
export async function saveReading(db: Database, command: ReadingCommand) {
  const { id, productCode, key, actor } = command;
  const input = saveReadingSchema.parse(command.input);
  const weightSource = input.weightSource ?? 'manual';
  // 幂等指纹保持旧客户端请求形状（未传 weightSource 时不补键），旧重试仍可重放。
  const payload = { id, productCode, ...input };
  return db.transaction(async (tx) => {
    await tx.get('SELECT id FROM stocktakes WHERE id=? FOR UPDATE', [id]);
    const replay = await replayCommand(tx, 'stocktake.reading', key, payload, actor, stocktakeLineSchema);
    if (replay) return replay;
    const counting = await lockCounting(tx, id);
    if (String(counting.inventory_layer) === 'bucket')
      throw new AppError('STOCKTAKE_LAYER_MISMATCH', '这张单按件重盘点，请按单件重量逐项填写实盘件数。', 422);
    // G1 also covers "continue counting": a cell that gained a second owner's stock is rejected early.
    await assertStocktakeOwnerUnique(tx, String(counting.warehouse_code), [productCode]);
    const row = await tx.get(`${lineSelect} WHERE s.stocktake_id=? AND s.product_code=?`, [id, productCode]);
    ensure(row, 'STOCKTAKE_LINE_MISSING', '商品不在固定盘点范围中');
    const before = reading(row);
    ensure(before.revision === input.expectedRevision, 'STALE_READING', '该行已被修改，输入已保留；请刷新并核对后重试');
    const take = await getStocktake(tx, id);
    // P19：重量来源校验（estimated 必须与服务端按快照公式重算一致；未揭示盲盘拒绝 estimated）。
    if (weightSource === 'estimated')
      validateEstimatedWeight({
        snapshotWeightGrams: before.snapshot.weightGrams,
        snapshotPackages: before.snapshot.packages,
        actualPackages: input.actual.packages,
        actualWeightGrams: input.actual.weightGrams,
        blindHidden: isBlindHidden(take),
      });
    await tx.run(
      `UPDATE stocktake_readings SET packages=?,weight_tonnes=?,weight_source=?,revision=revision+1,updated_by=?,updated_at=UTC_TIMESTAMP(3)
      WHERE stocktake_id=? AND product_code=?`,
      [input.actual.packages, gramsToDecimal(input.actual.weightGrams), weightSource, actor.username, id, productCode],
    );
    await tx.run('UPDATE stocktakes SET revision=revision+1 WHERE id=?', [id]);
    const after = reading(
      (await tx.get(`${lineSelect} WHERE s.stocktake_id=? AND s.product_code=?`, [id, productCode]))!,
    );
    // P19：weight_source 只用于重开抽屉判断；既有 stocktake.reading 审计字段保持原样（不新增来源字段）。
    const auditLine = (line: ReturnType<typeof reading>) => {
      const published = isBlindHidden(take) ? publicLine(take, line) : line;
      const { weightSource: _weightSource, ...rest } = published;
      return rest;
    };
    await audit(tx, actor, {
      action: 'stocktake.reading',
      targetId: id,
      before: auditLine(before),
      after: auditLine(after),
    });
    await saveCommand(tx, 'stocktake.reading', key, payload, actor, after);
    return after;
  });
}
