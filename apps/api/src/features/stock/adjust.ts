import { stockAdjustmentSchema, stockAdjustmentResultSchema, type StockAdjustment } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { createOperation, lockInventoryWriter } from '../inventory/operation.ts';
import { postInventory } from '../inventory/posting.ts';
import { activeMaster } from '../master-data/catalogs.ts';
import { stockOwnerForCell } from '../master-data/owners.ts';

export async function adjustStock(db: Database, input: StockAdjustment, key: string, actor: Actor) {
  const payload = stockAdjustmentSchema.parse(input);
  return db.transaction(async (tx) => {
    await lockInventoryWriter(tx);
    const replay = await replayCommand(tx, 'stock.adjust', key, payload, actor, stockAdjustmentResultSchema);
    if (replay) return replay;
    // P1-3: prefer the explicitly selected owner; without one only a single stock-row owner is used.
    // Ambiguous or empty cells are rejected (422) instead of borrowing the default owner.
    const ownerCode = payload.ownerCode
      ? (await activeMaster(tx, 'owners', payload.ownerCode)).code
      : await stockOwnerForCell(tx, payload.warehouseCode, payload.productCode);
    const targetId = `${payload.warehouseCode}/${payload.productCode}`;
    const operation = await createOperation(tx, 'stock.adjust', targetId, payload.reason, actor);
    const [change] = await postInventory(tx, operation, payload.warehouseCode, [{ ...payload, ownerCode }]);
    const result = stockAdjustmentResultSchema.parse({
      ...payload,
      ownerCode,
      operationId: operation.id,
      operationType: operation.type,
      before: change!.before,
      after: change!.after,
    });
    await audit(tx, actor, { action: operation.type, targetId: operation.id, before: result.before, after: result });
    await saveCommand(tx, 'stock.adjust', key, payload, actor, result);
    return result;
  });
}
