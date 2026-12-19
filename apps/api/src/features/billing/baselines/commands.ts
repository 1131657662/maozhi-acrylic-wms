import { randomUUID } from 'node:crypto';
import {
  billingBaselineConfirmSchema,
  billingBaselineCreateSchema,
  billingBaselineReplaceSchema,
  billingBaselineUpdateSchema,
} from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { audit, type Actor } from '../../../shared/audit.ts';
import { AppError } from '../../../shared/errors.ts';
import { hash } from '../../../shared/hash.ts';
import { ownerRow, requireAdmin, warehouseRow } from '../guards.ts';
import { utcNowSql } from '../clock.ts';
import { assertOpeningDate } from '../calendar.ts';
import { formatD, parseDec } from '../decimal.ts';
import { acquireBillingOwnerLock } from '../command.ts';
import { baselineInUse, openingBaselineOf } from './read.ts';
import { compareReference, systemReferenceAt } from './reference.ts';

type LineInput = { productCode: string; packages: number; weightTonnes: string };
async function validatedLines(tx: Database, ownerCode: string, lines: LineInput[]) {
  const seen = new Set<string>();
  for (const line of lines) {
    if (seen.has(line.productCode))
      throw new AppError('BILLING_BASELINE_DUPLICATE_PRODUCT', '同一开账基线中商品不能重复', 422);
    seen.add(line.productCode);
  }
  if (!lines.length) return [];
  const rows = await tx.all(
    `SELECT code,id FROM master_products WHERE owner_code=? AND code IN (${lines.map(() => '?').join(',')})`,
    [ownerCode, ...lines.map((line) => line.productCode)]);
  const ids = new Map(rows.map((row) => [String(row.code), String(row.id)]));
  return lines.map((line) => {
    const id = ids.get(line.productCode);
    if (!id) throw new AppError('BILLING_BASELINE_PRODUCT_INVALID', `商品 ${line.productCode} 不属于该货主或不存在`, 422);
    return { productId: id, productCode: line.productCode, packages: line.packages,
      weightTonnes: formatD(parseDec(line.weightTonnes), 4) };
  });
}
async function saveLines(tx: Database, baselineId: string, lines: Array<{ productId: string; packages: number; weightTonnes: string }>) {
  await tx.run('DELETE FROM billing_opening_baseline_lines WHERE baseline_id=?', [baselineId]);
  for (const line of lines)
    await tx.run(
      'INSERT INTO billing_opening_baseline_lines(baseline_id,product_id,packages,weight_tonnes) VALUES(?,?,?,?)',
      [baselineId, line.productId, line.packages, line.weightTonnes]);
}
async function ensureNoDraft(tx: Database, ownerCode: string, warehouseCode: string, exceptId = '') {
  const hit = await tx.get(
    "SELECT id FROM billing_opening_baselines WHERE owner_code=? AND warehouse_code=? AND status='draft' AND id<>? LIMIT 1",
    [ownerCode, warehouseCode, exceptId]);
  if (hit) throw new AppError('BILLING_BASELINE_DRAFT_EXISTS', '该货主与仓库已有开账基线草稿，请继续编辑或确认现有草稿', 409);
}
async function validateSupersedes(tx: Database, supersedesId: string, ownerCode: string, warehouseCode: string) {
  const old = await tx.get('SELECT * FROM billing_opening_baselines WHERE id=?', [supersedesId]);
  if (!old || String(old.owner_code) !== ownerCode || String(old.warehouse_code) !== warehouseCode)
    throw new AppError('BILLING_BASELINE_SUPERSEDES_INVALID', '被替换的开账基线不属于该货主与仓库', 422);
  if (String(old.status) !== 'confirmed')
    throw new AppError('BILLING_BASELINE_SUPERSEDES_INVALID', '仅已确认的开账基线可以替换', 409);
  if (await baselineInUse(tx, old))
    throw new AppError('BILLING_BASELINE_IN_USE', '该开账基线已被已确认费用单引用，不能替换；请通过费用单更正处理', 409);
  return old;
}
async function auditState(tx: Database, id: string) {
  const row = await tx.get('SELECT * FROM billing_opening_baselines WHERE id=?', [id]);
  const lines = await tx.all(
    'SELECT product_id AS productId,packages,weight_tonnes AS weightTonnes FROM billing_opening_baseline_lines WHERE baseline_id=? ORDER BY product_id', [id]);
  return { ...row, lines };
}
export async function createOpeningBaseline(db: Database, raw: unknown, actor: Actor) {
  requireAdmin(actor);
  const input = billingBaselineCreateSchema.parse(raw);
  await ownerRow(db, input.ownerCode, true);
  await warehouseRow(db, input.warehouseCode, true);
  assertOpeningDate(input.effectiveFrom);
  return db.transaction(async (tx) => {
    await acquireBillingOwnerLock(tx, input.ownerCode);
    await ensureNoDraft(tx, input.ownerCode, input.warehouseCode);
    if (input.supersedesId) await validateSupersedes(tx, input.supersedesId, input.ownerCode, input.warehouseCode);
    const lines = await validatedLines(tx, input.ownerCode, input.lines);
    const max = await tx.get('SELECT COALESCE(MAX(version_no),0) AS maxVersion FROM billing_opening_baselines WHERE owner_code=? AND warehouse_code=?', [input.ownerCode, input.warehouseCode]);
    const id = randomUUID(), now = utcNowSql();
    await tx.run(
      `INSERT INTO billing_opening_baselines(id,owner_code,warehouse_code,effective_from,version_no,status,supersedes_id,
       source_description,revision,created_by,created_at,updated_by,updated_at) VALUES(?,?,?,?,?,'draft',?,?,0,?,?,?,?)`,
      [id, input.ownerCode, input.warehouseCode, input.effectiveFrom, Number(max?.maxVersion ?? 0) + 1,
        input.supersedesId ?? null, input.sourceDescription, actor.username, now, actor.username, now]);
    await saveLines(tx, id, lines);
    const after = await openingBaselineOf(tx, (await tx.get('SELECT * FROM billing_opening_baselines WHERE id=?', [id]))!);
    await audit(tx, actor, { action: 'billing.opening_baseline.create', targetId: id, before: null, after });
    return after;
  });
}
export async function updateOpeningBaseline(db: Database, id: string, raw: unknown, actor: Actor) {
  requireAdmin(actor);
  const input = billingBaselineUpdateSchema.parse(raw);
  const ownerHint = await db.get('SELECT owner_code AS ownerCode FROM billing_opening_baselines WHERE id=?', [id]);
  return db.transaction(async (tx) => {
    if (ownerHint) await acquireBillingOwnerLock(tx, String(ownerHint.ownerCode));
    const row = await tx.get('SELECT * FROM billing_opening_baselines WHERE id=? FOR UPDATE', [id]);
    if (!row) throw new AppError('BILLING_BASELINE_NOT_FOUND', '开账基线不存在', 404);
    const ownerCode = String(row.owner_code), warehouseCode = String(row.warehouse_code);
    await ownerRow(tx, ownerCode, true);
    await warehouseRow(tx, warehouseCode, true);
    if (String(row.status) !== 'draft')
      throw new AppError('BILLING_BASELINE_IMMUTABLE', '已确认或已替换的开账基线不可编辑', 409);
    if (Number(row.revision) !== input.revision)
      throw new AppError('BILLING_REVISION_CONFLICT', '开账基线草稿已被更新，请刷新后重试', 409);
    if (input.effectiveFrom) assertOpeningDate(input.effectiveFrom);
    const before = await openingBaselineOf(tx, row);
    const now = utcNowSql();
    await tx.run(
      `UPDATE billing_opening_baselines SET effective_from=?,source_description=?,revision=revision+1,
       updated_by=?,updated_at=? WHERE id=?`,
      [input.effectiveFrom ?? String(row.effective_from), input.sourceDescription ?? String(row.source_description),
        actor.username, now, id]);
    if (input.lines) await saveLines(tx, id, await validatedLines(tx, ownerCode, input.lines));
    const after = await openingBaselineOf(tx, (await tx.get('SELECT * FROM billing_opening_baselines WHERE id=?', [id]))!);
    await audit(tx, actor, { action: 'billing.opening_baseline.update', targetId: id, before, after });
    return after;
  });
}
export async function confirmOpeningBaseline(db: Database, id: string, raw: unknown, actor: Actor) {
  requireAdmin(actor);
  const input = billingBaselineConfirmSchema.parse(raw);
  const ownerHint = await db.get('SELECT owner_code AS ownerCode FROM billing_opening_baselines WHERE id=?', [id]);
  return db.transaction(async (tx) => {
    if (ownerHint) await acquireBillingOwnerLock(tx, String(ownerHint.ownerCode));
    const row = await tx.get('SELECT * FROM billing_opening_baselines WHERE id=? FOR UPDATE', [id]);
    if (!row) throw new AppError('BILLING_BASELINE_NOT_FOUND', '开账基线不存在', 404);
    const ownerCode = String(row.owner_code), warehouseCode = String(row.warehouse_code);
    if (String(row.status) === 'confirmed')
      throw new AppError('BILLING_BASELINE_ALREADY_CONFIRMED', '开账基线已确认，不能重复确认', 409);
    if (String(row.status) !== 'draft')
      throw new AppError('BILLING_BASELINE_IMMUTABLE', '该开账基线已被替换，不能确认', 409);
    if (Number(row.revision) !== input.revision)
      throw new AppError('BILLING_REVISION_CONFLICT', '开账基线草稿已被更新，请刷新后重试', 409);
    const before = await openingBaselineOf(tx, row);
    const ref = await systemReferenceAt(tx, ownerCode, warehouseCode, String(row.effective_from));
    const check = compareReference(before.lines, ref);
    const differenceReason = input.differenceReason === undefined ? row.difference_reason : input.differenceReason;
    const reasonText = differenceReason == null ? '' : String(differenceReason).trim();
    if (check.hasDifference && !reasonText)
      throw new AppError('BILLING_BASELINE_DIFFERENCE_REASON_REQUIRED', '与系统账面参考存在差异或参考不可得，必须填写差异说明后才能确认基线', 422);
    if (row.supersedes_id) {
      const old = await validateSupersedes(tx, String(row.supersedes_id), ownerCode, warehouseCode);
      await tx.run("UPDATE billing_opening_baselines SET status='superseded',revision=revision+1,updated_by=?,updated_at=? WHERE id=?",
        [actor.username, utcNowSql(), String(old.id)]);
      await audit(tx, actor, {
        action: 'billing.opening_baseline.supersede', targetId: String(old.id),
        before: { ownerCode, warehouseCode, versionNo: Number(old.version_no), status: 'confirmed' },
        after: { ownerCode, warehouseCode, versionNo: Number(old.version_no), status: 'superseded',
          supersededByVersion: Number(row.version_no), reason: row.supersede_reason ?? reasonText },
      });
    }
    const lines = await tx.all(
      'SELECT product_id AS productId,packages,weight_tonnes AS weightTonnes FROM billing_opening_baseline_lines WHERE baseline_id=? ORDER BY product_id', [id]);
    const hashInput = {
      ownerCode, warehouseCode, effectiveFrom: String(row.effective_from), versionNo: Number(row.version_no),
      supersedesId: row.supersedes_id ?? null, sourceDescription: String(row.source_description),
      differenceReason: reasonText || null, lines,
    };
    const confirmedHash = hash(JSON.stringify(hashInput));
    const now = utcNowSql();
    await tx.run(
      `UPDATE billing_opening_baselines SET status='confirmed',difference_reason=?,confirmed_hash=?,
       confirmed_by=?,confirmed_at=?,revision=revision+1,updated_by=?,updated_at=? WHERE id=?`,
      [reasonText || null, confirmedHash, actor.username, now, actor.username, now, id]);
    const after = await openingBaselineOf(tx, (await tx.get('SELECT * FROM billing_opening_baselines WHERE id=?', [id]))!);
    await audit(tx, actor, { action: 'billing.opening_baseline.confirm', targetId: id, before, after });
    return after;
  });
}
export async function replaceOpeningBaseline(db: Database, id: string, raw: unknown, actor: Actor) {
  requireAdmin(actor);
  const input = billingBaselineReplaceSchema.parse(raw);
  const ownerHint = await db.get('SELECT owner_code AS ownerCode FROM billing_opening_baselines WHERE id=?', [id]);
  return db.transaction(async (tx) => {
    if (ownerHint) await acquireBillingOwnerLock(tx, String(ownerHint.ownerCode));
    const oldRow = await tx.get('SELECT * FROM billing_opening_baselines WHERE id=? FOR UPDATE', [id]);
    if (!oldRow) throw new AppError('BILLING_BASELINE_NOT_FOUND', '开账基线不存在', 404);
    const ownerCode = String(oldRow.owner_code), warehouseCode = String(oldRow.warehouse_code);
    await ownerRow(tx, ownerCode, true);
    await warehouseRow(tx, warehouseCode, true);
    await validateSupersedes(tx, id, ownerCode, warehouseCode);
    await ensureNoDraft(tx, ownerCode, warehouseCode);
    const effectiveFrom = input.effectiveFrom ?? String(oldRow.effective_from);
    assertOpeningDate(effectiveFrom);
    const oldLines = await tx.all(
      `SELECT p.code AS productCode,l.packages,l.weight_tonnes AS weightTonnes FROM billing_opening_baseline_lines l
       JOIN master_products p ON p.id=l.product_id WHERE l.baseline_id=? ORDER BY p.code`, [id]);
    const rawLines: LineInput[] = input.lines ?? oldLines.map((line) => ({
      productCode: String(line.productCode), packages: Number(line.packages), weightTonnes: String(line.weightTonnes) }));
    const lines = await validatedLines(tx, ownerCode, rawLines);
    const max = await tx.get('SELECT COALESCE(MAX(version_no),0) AS maxVersion FROM billing_opening_baselines WHERE owner_code=? AND warehouse_code=?', [ownerCode, warehouseCode]);
    const newId = randomUUID(), now = utcNowSql();
    await tx.run(
      `INSERT INTO billing_opening_baselines(id,owner_code,warehouse_code,effective_from,version_no,status,supersedes_id,
       supersede_reason,source_description,difference_reason,revision,created_by,created_at,updated_by,updated_at)
       VALUES(?,?,?,?,?,'draft',?,?,?,?,0,?,?,?,?)`,
      [newId, ownerCode, warehouseCode, effectiveFrom, Number(max?.maxVersion ?? 0) + 1, id, input.reason,
        input.sourceDescription ?? String(oldRow.source_description), input.differenceReason ?? null,
        actor.username, now, actor.username, now]);
    await saveLines(tx, newId, lines);
    const after = await openingBaselineOf(tx, (await tx.get('SELECT * FROM billing_opening_baselines WHERE id=?', [newId]))!);
    const state = await auditState(tx, newId);
    await audit(tx, actor, {
      action: 'billing.opening_baseline.create', targetId: newId, before: null,
      after: { ...state, ownerCode, warehouseCode, supersedesId: id, reason: input.reason },
    });
    return after;
  });
}
