import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Database } from '../../../db/mysql.ts';
import { audit, type Actor } from '../../../shared/audit.ts';
import { AppError } from '../../../shared/errors.ts';
import { hash } from '../../../shared/hash.ts';
import { jsonOf } from '../guards.ts';
import { stableJson } from './stable.ts';
import { billingExcelManifestIndexPath, billingExcelEngine } from './engine.ts';
import { controlledTemplatePath, excelTemplateAvailable, BILLING_EXCEL_KEY, BILLING_EXCEL_VERSION } from './template.ts';
import { buildFrozenInvoiceV11 } from './frozen-v11.ts';

export async function exportInvoiceExcel(db: Database, id: string, actor: Actor): Promise<{ buffer: Buffer; fileName: string }> {
  const invoice = await db.get('SELECT * FROM billing_invoices WHERE id=?', [id]);
  if (!invoice) throw new AppError('BILLING_INVOICE_NOT_FOUND', '费用单据不存在', 404);
  const snap = await db.get('SELECT * FROM billing_invoice_snapshots WHERE invoice_id=?', [id]);
  if (!snap) throw new AppError('BILLING_INVOICE_NOT_FOUND', '费用单据记录不存在', 404);
  const publicSnapshot = (jsonOf(snap.public_snapshot_json) ?? null) as Record<string, any> | null;
  const internalSnapshot = (jsonOf(snap.internal_snapshot_json) ?? null) as Record<string, any> | null;
  if (!publicSnapshot || !internalSnapshot || publicSnapshot.documentKind !== 'billing_invoice')
    throw new AppError('BILLING_EXCEL_SNAPSHOT_INVALID', '费用单已确认内容无效，未生成文件', 422);
  if (hash(stableJson({ publicSnapshot, internalSnapshot })) !== String(snap.snapshot_hash))
    throw new AppError('BILLING_EXCEL_SNAPSHOT_INVALID', '费用单已确认内容完整性检查失败，未生成文件', 422);
  if (snap.template_excel_key && (String(snap.template_excel_key) !== BILLING_EXCEL_KEY || String(snap.template_excel_version) !== BILLING_EXCEL_VERSION))
    throw new AppError('BILLING_EXCEL_TEMPLATE_MISSING', '历史核对用 Excel 模板在当前系统不可用，不能生成文件', 409);
  if (!(await excelTemplateAvailable()))
    throw new AppError('BILLING_EXCEL_TEMPLATE_MISSING', '尚未配置可用的核对用 Excel 模板，暂不能导出；出账不受影响', 409);
  let manifestIndex: any;
  try { manifestIndex = JSON.parse(await readFile(billingExcelManifestIndexPath(), 'utf8')); }
  catch { throw new AppError('BILLING_EXCEL_TEMPLATE_MISSING', '核对用 Excel 模板清单不可读取，未生成文件', 409); }
  const active = manifestIndex?.active;
  const entry = Array.isArray(manifestIndex?.versions) ? manifestIndex.versions.find((v: any) => v.templateKey === active?.templateKey && v.templateVersion === active?.templateVersion) : null;
  if (!active || active.templateKey !== BILLING_EXCEL_KEY || active.templateVersion !== BILLING_EXCEL_VERSION || !entry)
    throw new AppError('BILLING_EXCEL_TEMPLATE_MISSING', '核对用 Excel 模板清单版本不匹配或缺少模板条目，未生成文件', 409);
  const templateBytes = await readFile(controlledTemplatePath());
  const templateSha = createHash('sha256').update(templateBytes).digest('hex');
  if (entry.templateSha256 !== templateSha)
    throw new AppError('BILLING_EXCEL_TEMPLATE_INVALID', '核对用 Excel 模板文件检查失败，未生成文件', 422);
  let engine: Awaited<ReturnType<typeof billingExcelEngine>>;
  try { engine = await billingExcelEngine(); }
  catch { throw new AppError('BILLING_EXCEL_TEMPLATE_MISSING', '核对用 Excel 生成服务暂不可用，未生成文件', 409); }
  const frozen = buildFrozenInvoiceV11(invoice, publicSnapshot);
  frozen.snapshotSha256 = engine.computeSnapshotSha256(frozen);
  try { engine.validateFrozenInvoice(frozen); }
  catch (error) {
    const reason = error instanceof Error ? error.message : '已确认内容检查未通过';
    throw new AppError('BILLING_EXCEL_GENERATION_FAILED', `核对用 Excel 已确认内容检查失败，未生成文件：${reason}`, 422);
  }
  let generated: { buffer: Buffer; fileName: string };
  try { generated = await engine.generateWorkbookBuffer(frozen, { cacheMode: 'export' }); }
  catch (error) {
    const reason = error instanceof Error ? error.message : '生成失败';
    throw new AppError('BILLING_EXCEL_GENERATION_FAILED', `核对用 Excel 生成失败，未生成文件：${reason}`, 422);
  }
  if (!generated.buffer?.length || generated.buffer.subarray(0, 2).toString() !== 'PK')
    throw new AppError('BILLING_EXCEL_GENERATION_FAILED', '核对用 Excel 输出文件无效，未生成文件', 422);
  const fileSha = createHash('sha256').update(generated.buffer).digest('hex');
  const invoiceNo = String(publicSnapshot.invoiceNo ?? invoice.invoice_no).replace(/[^A-Za-z0-9._-]/g, '_');
  const fileName = `billing-invoice-${invoiceNo}-v${Number(invoice.version_no)}.xlsx`;
  await db.transaction(async (tx) => {
    await tx.run(
      `UPDATE billing_invoice_snapshots SET template_excel_key=COALESCE(template_excel_key,?),
       template_excel_version=COALESCE(template_excel_version,?),template_excel_hash=COALESCE(template_excel_hash,?)
       WHERE invoice_id=?`, [BILLING_EXCEL_KEY, BILLING_EXCEL_VERSION, templateSha, id]);
    await audit(tx, actor, {
      action: 'billing.invoice.excel_export', targetId: id, before: null,
      after: { ownerCode: String(invoice.owner_code), invoiceNo: String(invoice.invoice_no),
        versionNo: Number(invoice.version_no), templateKey: BILLING_EXCEL_KEY, templateVersion: BILLING_EXCEL_VERSION,
        templateSha256: templateSha, fileSha256: fileSha, fileName, bytes: generated.buffer.length },
    });
  });
  return { buffer: generated.buffer, fileName };
}
