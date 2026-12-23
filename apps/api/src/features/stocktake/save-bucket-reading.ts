import { saveBucketReadingSchema, stocktakeLineSchema, type SaveBucketReading } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { lockCounting } from './window.ts';
import { getStocktake } from './read-model.ts';
import { bucketLine, bucketLineSelect } from './bucket-read-model.ts';
import { isBlindHidden, publicLine } from './visibility.ts';

interface BucketReadingCommand {
  id: string;
  input: SaveBucketReading;
  key: string;
  actor: Actor;
}

async function selectLine(db: Database, id: string, key: SaveBucketReading) {
  return db.get(
    `${bucketLineSelect} WHERE s.stocktake_id=? AND s.owner_code=? AND s.product_code=?
      AND s.batch_key=IFNULL(?,'') AND s.grade_key=IFNULL(?,'') AND s.piece_weight_grams=?`,
    [id, key.ownerCode, key.productCode, key.batchId, key.grade, key.pieceWeightGrams],
  );
}

export async function saveBucketReading(db: Database, command: BucketReadingCommand) {
  const { id, key, actor } = command;
  const input = saveBucketReadingSchema.parse(command.input),
    payload = { id, ...input };
  return db.transaction(async (tx) => {
    await tx.get('SELECT id FROM stocktakes WHERE id=? FOR UPDATE', [id]);
    const replay = await replayCommand(tx, 'stocktake.bucket-reading', key, payload, actor, stocktakeLineSchema);
    if (replay) return replay;
    const counting = await lockCounting(tx, id);
    if (String(counting.inventory_layer) !== 'bucket')
      throw new AppError('STOCKTAKE_LAYER_MISMATCH', '这张单按包数和吨数盘点，请填写实盘包数和总吨数。', 422);
    const row = await selectLine(tx, id, input);
    if (!row)
      throw new AppError(
        'STOCKTAKE_BUCKET_LINE_MISSING',
        '这项件重明细不在本次抽盘范围内。请刷新盘点单，核对要录入的商品和单件重量。',
        422,
      );
    const take = await getStocktake(tx, id);
    const before = bucketLine(row);
    if (before.revision !== input.expectedRevision)
      throw new AppError('STALE_READING', '该行已被修改，输入已保留；请刷新并核对后重试');
    await tx.run(
      `UPDATE stocktake_bucket_readings SET pieces=?,revision=revision+1,updated_by=?,updated_at=UTC_TIMESTAMP(3)
      WHERE stocktake_id=? AND owner_code=? AND product_id=?
        AND batch_key=IFNULL(?,'') AND grade_key=IFNULL(?,'') AND piece_weight_grams=?`,
      [
        input.pieces,
        actor.username,
        id,
        String(row.owner_code),
        String(row.product_id),
        input.batchId,
        input.grade,
        input.pieceWeightGrams,
      ],
    );
    await tx.run('UPDATE stocktakes SET revision=revision+1 WHERE id=?', [id]);
    const after = bucketLine((await selectLine(tx, id, input))!);
    await audit(tx, actor, {
      action: 'stocktake.reading',
      targetId: id,
      before: isBlindHidden(take) ? publicLine(take, before) : before,
      after: isBlindHidden(take) ? publicLine(take, after) : after,
    });
    await saveCommand(tx, 'stocktake.bucket-reading', key, payload, actor, after);
    return after;
  });
}
