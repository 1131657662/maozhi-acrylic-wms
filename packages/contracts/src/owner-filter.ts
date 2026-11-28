import { z } from 'zod';

/**
 * Owner filter copy shared by API error messages and Web UI (P1_2 §5).
 * Owner codes stay internal; the Web only ever renders the Chinese copy below.
 */
export const ownerFilterCopy = {
  all: '全部货主',
  label: '货主',
  showInactive: '显示停用货主',
  inactive: '已停用',
  unknown: '未识别的货主筛选',
  clear: '清除货主筛选',
  viewAll: '查看全部货主',
  emptyForOwner: '该货主暂无数据',
  inactiveEmpty: '该货主已停用，历史无记录',
  missing: '历史未记录',
  candidateFailed: '货主候选加载失败',
  noMatch: '没有匹配的货主',
  retry: '重试',
  noContact: '无默认联系人',
} as const;

/** One `owner` query parameter with comma-separated codes, or repeated parameters. */
export const ownerCodesSchema = z.preprocess(
  (value) => {
    const values = Array.isArray(value) ? value : [value];
    const codes = values.flatMap((entry) => (typeof entry === 'string' ? entry.split(',') : []));
    const normalized = [...new Set(codes.map((code) => code.trim()).filter(Boolean))];
    return normalized.length ? normalized : undefined;
  },
  z.array(z.string().trim().min(1).max(80)).max(100).optional(),
);

export const ownerFilterFields = { owner: ownerCodesSchema };

/** Owner display note shared by list and candidate rows (Q11). */
export function ownerDisplayNote(owner: {
  contact?: string | null;
  phone?: string | null;
  address?: string | null;
}): string {
  const contact = owner.contact?.trim() || owner.phone?.trim() || ownerFilterCopy.noContact;
  const address = owner.address?.trim() || '—';
  return `${contact} · ${address}`;
}
