import type { FormDraftBase, FormDraftBaseInput } from './draft-storage';

/**
 * R02/R03 草稿作用域与绑定纯函数：
 * - 行内新建商品/批次按“场景 + 锁定货主 +（批次）锁定商品”隔离草稿槽；
 * - 恢复草稿时锁定字段最后覆盖；编辑草稿与原始版本/摘要/行身份比对。
 */

/** 商品草稿槽 id：编辑按商品编码；单据行锁定入口按锁定货主；独立新建保持 'new'。 */
export function productDraftId(input: { editingCode?: string; lockOwnerCode?: string }): string {
  if (input.editingCode) return input.editingCode;
  return input.lockOwnerCode ? `new:document:${input.lockOwnerCode}` : 'new';
}

/** 商品草稿恢复时强制覆盖的锁定字段：编辑态锁已建档货主；单据行新建锁当前货主。 */
export function productDraftLocked(input: {
  editingOwnerCode?: string;
  lockOwnerCode?: string;
}): Record<string, unknown> | undefined {
  const ownerCode = input.editingOwnerCode ?? input.lockOwnerCode;
  return ownerCode ? { ownerCode } : undefined;
}

/** 批次草稿槽 id：编辑按批次 id；锁定入口按场景+货主+商品；独立新建保持 'new'。 */
export function batchDraftId(input: {
  editingId?: string;
  lockParties?: boolean;
  lockSource?: 'document' | 'product';
  ownerCode?: string;
  productId?: string;
}): string {
  if (input.editingId) return input.editingId;
  if (!input.lockParties) return 'new';
  return `new:${input.lockSource ?? 'document'}:${input.ownerCode ?? ''}:${input.productId ?? ''}`;
}

/** 批次草稿恢复时强制覆盖的锁定字段：编辑态锁已建档货主/商品；锁定入口锁当前行货主/商品。 */
export function batchDraftLocked(input: {
  editingOwnerCode?: string;
  editingProductId?: string;
  lockParties?: boolean;
  ownerCode?: string;
  productId?: string;
}): Record<string, unknown> | undefined {
  if (input.editingOwnerCode !== undefined || input.editingProductId !== undefined) {
    const locked: Record<string, unknown> = {};
    if (input.editingOwnerCode !== undefined) locked.ownerCode = input.editingOwnerCode;
    if (input.editingProductId !== undefined) locked.productId = input.editingProductId;
    return Object.keys(locked).length ? locked : undefined;
  }
  if (!input.lockParties) return undefined;
  const locked: Record<string, unknown> = {};
  if (input.ownerCode !== undefined) locked.ownerCode = input.ownerCode;
  if (input.productId !== undefined) locked.productId = input.productId;
  return Object.keys(locked).length ? locked : undefined;
}

/** 恢复草稿时把锁定字段最后覆盖到已解析的草稿值上（空值 undefined 不覆盖）。 */
export function mergeLockedDraftValues(
  saved: Record<string, unknown>,
  locked?: Record<string, unknown>,
): Record<string, unknown> {
  if (!locked) return saved;
  const merged: Record<string, unknown> = { ...saved };
  for (const [field, value] of Object.entries(locked)) {
    if (value !== undefined) merged[field] = value;
  }
  return merged;
}

/** 编辑草稿的 base 与当前单据基线是否完全一致（版本、摘要、行身份顺序）。 */
export function sameDraftBase(saved: FormDraftBase | undefined, current: FormDraftBaseInput): boolean {
  if (!saved) return false;
  return (
    saved.revision === current.revision &&
    saved.digest === current.digest &&
    saved.lineIds.length === current.lineIds.length &&
    saved.lineIds.every((id, index) => id === current.lineIds[index])
  );
}
