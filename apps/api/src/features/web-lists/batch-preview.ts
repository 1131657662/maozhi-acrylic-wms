import {
  batchPreviewResponseSchema,
  type BatchPreviewCommand,
  type BatchPreviewResponse,
  type LifecycleKind,
  type LifecyclePreview,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { lifecyclePreview } from '../document-lifecycle/preview.ts';

function quantities(preview: LifecyclePreview) {
  return {
    // 入库撤销是扣回（delta 为负），出库撤销是补回（delta 为正）；对外统一显示需撤销的数量。
    packages: preview.lines.reduce((sum, line) => sum + Math.abs(line.packagesDelta), 0),
    weightGrams: preview.lines.reduce((sum, line) => sum + Math.abs(line.weightDeltaGrams), 0),
  };
}

function blocked(id: string, code: string, message: string): BatchPreviewResponse['items'][number] {
  return {
    id,
    number: '未知单据',
    status: null,
    allowed: false,
    token: '',
    packages: 0,
    weightGrams: 0,
    originalEffectiveDates: [],
    blockers: [{ code, message }],
  };
}

async function previewItem(
  db: Database,
  kind: LifecycleKind,
  id: string,
): Promise<BatchPreviewResponse['items'][number]> {
  let preview: LifecyclePreview;
  try {
    preview = await lifecyclePreview(db, { kind, id });
  } catch (error) {
    // P8-L：单号不存在不整体 404；该项给出中文原因，其余照常预览。
    if (error instanceof AppError)
      return blocked(id, error.code, error.code === 'NOT_FOUND' ? '单据不存在或已删除，不能撤销。' : error.message);
    throw error;
  }
  // 批量撤销只执行 reverse；未入账单据只能作废，不能混入批量撤销。
  const blockers =
    preview.action === 'void'
      ? [...preview.blockers, { code: 'INVALID_TRANSITION', message: '未入账单据只能作废，不能撤销。' }]
      : preview.blockers;
  return {
    id,
    number: preview.number,
    status: preview.status,
    allowed: preview.allowed && preview.action === 'reverse',
    token: preview.token,
    ...quantities(preview),
    originalEffectiveDates: preview.originalEffectiveDates,
    blockers,
  };
}

/** P8-L：一次请求返回 1–50 单的撤销资格；只读，不写库存/审计。 */
export async function executeBatchPreview(db: Database, command: BatchPreviewCommand): Promise<BatchPreviewResponse> {
  const items: BatchPreviewResponse['items'] = [];
  for (const id of command.ids) items.push(await previewItem(db, command.kind, id));
  return batchPreviewResponseSchema.parse({ kind: command.kind, total: items.length, items });
}
