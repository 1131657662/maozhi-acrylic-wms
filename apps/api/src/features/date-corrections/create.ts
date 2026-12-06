import { randomUUID } from 'node:crypto';
import {
  dateCorrectionInputSchema,
  dateCorrectionSchema,
  type CorrectionTarget,
  type DateCorrection,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { sqlDate } from '../../db/dates.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError, ensure } from '../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { lockInventoryWriter } from '../inventory/operation.ts';
import { documentSyncDates, syncDocumentEffectiveDate } from '../inventory/effective-date.ts';
import { assertPeriodsOpen } from '../accounting-periods/guard.ts';
import { assertWarehouseOpen } from '../stocktake/window.ts';
import { validateBusinessDate } from '../business-date/policy.ts';
import { assertDocumentDateCorrectionTripLevel, mirrorDocumentDateCorrection } from '../trips/date-corrections.ts';
import { dateCorrectionDocument, readDateCorrections } from './read.ts';

interface Command extends CorrectionTarget {
  input: unknown;
  key: string;
  actor: Actor;
}
async function append(db: Database, record: DateCorrection) {
  await db.run(
    `INSERT INTO document_date_corrections
    (id,document_kind,document_id,previous_correction_id,before_date,after_date,reason,actor,operation_id,created_at,revision)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
    [
      record.id,
      record.documentKind,
      record.documentId,
      record.previousCorrectionId,
      record.beforeDate,
      record.afterDate,
      record.reason,
      record.actor,
      record.operationId,
      sqlDate(record.createdAt),
      record.revision,
    ],
  );
}
async function correct(db: Database, command: Command) {
  // P5-2：多趟出库单的整单日期更正必须 422，零写入；单趟仍走兼容路径。
  if (command.kind === 'outbound') await assertDocumentDateCorrectionTripLevel(db, command.id);
  const row = await dateCorrectionDocument(db, command, true);
  await assertWarehouseOpen(db, String(row.warehouse_code));
  const current = await readDateCorrections(db, command);
  if (!current.allowed) throw new AppError('DATE_CORRECTION_FORBIDDEN', current.blockedReason!, 422);
  const input = dateCorrectionInputSchema.parse(command.input);
  ensure(input.expectedRevision === current.revision, 'STALE_DATE_CORRECTION', '业务日期已被更正，请重新打开抽屉核对');
  const validated = validateBusinessDate({ businessDate: input.afterDate, backdateConfirmed: input.backdateConfirmed });
  // P3-0d：日期更正同时移动确认与数量更正流水；移出/移入任何一个已关账期间都必须拒绝（零写入）。
  const movedDates = (await documentSyncDates(db, command.kind, command.id)).filter(
    (date) => date !== validated.businessDate,
  );
  if (movedDates.length) await assertPeriodsOpen(db, [...movedDates, validated.businessDate]);
  const record = dateCorrectionSchema.parse({
    id: randomUUID(),
    documentKind: command.kind,
    documentId: command.id,
    previousCorrectionId: current.records.at(-1)?.id ?? null,
    beforeDate: current.effectiveBusinessDate,
    afterDate: input.afterDate,
    reason: input.reason,
    actor: command.actor.username,
    operationId: randomUUID(),
    createdAt: new Date().toISOString(),
    revision: current.revision + 1,
  });
  await append(db, record);
  // P3-0a：确认流水随单据有效业务日期移动，只改归属日，不改数量、不新增流水。
  const journalRows = await syncDocumentEffectiveDate(db, command.kind, command.id, validated.businessDate);
  // P5-2：单趟出库的兼容路径同时补一条趟级更正链，使趟有效业务日/月单与整单更正一致。
  const tripCorrection =
    command.kind === 'outbound'
      ? await mirrorDocumentDateCorrection(db, {
          orderId: command.id,
          afterDate: validated.businessDate,
          reason: input.reason,
          actor: command.actor,
        })
      : null;
  await audit(db, command.actor, {
    action: `date-correction.${command.kind}`,
    targetId: command.id,
    before: { businessDate: record.beforeDate },
    after: {
      businessDate: record.afterDate,
      reason: record.reason,
      dateCorrectionId: record.id,
      revision: record.revision,
      operationId: record.operationId,
      businessDateConfirmation: validated,
      journalEffectiveDate: validated.businessDate,
      journalRows,
      ...(tripCorrection ? { tripCorrectionId: tripCorrection.id, tripSeq: tripCorrection.seq } : {}),
      ...(command.kind === 'inbound' ? { receiptNo: row.receipt_no } : { orderNo: row.order_no }),
    },
  });
  return record;
}
export async function createDateCorrection(db: Database, command: Command) {
  const input = dateCorrectionInputSchema.parse(command.input);
  return db.transaction(async (tx) => {
    await lockInventoryWriter(tx);
    const scope = 'date-correction.create',
      payload = { kind: command.kind, id: command.id, ...input };
    const previous = await replayCommand(tx, scope, command.key, payload, command.actor, dateCorrectionSchema);
    if (previous) return previous;
    const record = await correct(tx, { ...command, input });
    await saveCommand(tx, scope, command.key, payload, command.actor, record);
    return record;
  });
}
