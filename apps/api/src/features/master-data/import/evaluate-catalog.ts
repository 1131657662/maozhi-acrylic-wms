import {
  normalizePlate,
  plateSchema,
  type MasterCatalogImportKind,
} from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { clip } from './cells.ts';
import { catalogImportSpecs } from './catalog-definitions.ts';
import type { EvaluatedRow, ImportPayload, ParsedImportRow } from './types.ts';

const TEXT_LIMITS: Record<string, [number, string]> = {
  编码: [64, '编码'],
  名称: [200, '名称'],
  联系人: [100, '联系人'],
  电话: [50, '电话'],
  地址: [500, '地址'],
  备注: [500, '备注'],
  车牌: [100, '车牌'],
  司机: [100, '司机'],
};

function payloadOf(cells: Record<string, string>): ImportPayload {
  const name = cells['名称'] ?? cells['车牌'] ?? '';
  return {
    ownerCode: '',
    ownerName: '',
    name: clip(name, 200),
    model: '',
    code: cells['编码'] ? clip(cells['编码'], 64) : null,
    contact: cells['联系人'] || null,
    phone: cells['电话'] || null,
    address: cells['地址'] || null,
    plate: cells['车牌'] ? clip(cells['车牌'], 100) : null,
    driver: cells['司机'] || null,
    memo: cells['备注'] || null,
    customFields: {},
  };
}

function keyOf(kind: MasterCatalogImportKind, cells: Record<string, string>): string {
  if (catalogImportSpecs[kind].key === 'code') return cells['编码'] ?? '';
  if (catalogImportSpecs[kind].key === 'normalized_plate') return normalizePlate(cells['车牌'] ?? '');
  return (cells['名称'] ?? '').trim();
}

async function existingKeys(db: Database, kind: MasterCatalogImportKind): Promise<Set<string>> {
  const keys = new Set<string>();
  const collect = (rows: Array<Record<string, unknown>>, column: string) => {
    for (const row of rows) keys.add(String(row[column] ?? ''));
  };
  if (kind === 'categories') {
    // 编码在所有历史行（含软删）上唯一：命中即跳过，避免确认时撞唯一键。
    collect(await db.all('SELECT code FROM master_product_categories'), 'code');
  } else if (kind === 'warehouses') {
    collect(await db.all('SELECT name FROM master_warehouses WHERE source_del_flag=0'), 'name');
  } else if (kind === 'customers') {
    collect(await db.all('SELECT name FROM master_customers WHERE source_del_flag=0'), 'name');
  } else if (kind === 'owners') {
    collect(await db.all('SELECT name FROM master_owners WHERE source_del_flag=0'), 'name');
  } else {
    collect(await db.all('SELECT plate_normalized FROM master_vehicles'), 'plate_normalized');
  }
  return keys;
}

function textIssue(cells: Record<string, string>): string | null {
  for (const [header, [max, label]] of Object.entries(TEXT_LIMITS)) {
    if ((cells[header] ?? '').length > max) return `${label}最多 ${max} 个字符`;
  }
  return null;
}

/**
 * P11-1 新增 5 类导入的逐行校验：只读取库，不创建档案。
 * 重复键（分类编码/仓库客户货主名称/车辆车牌）计「跳过」；错误行只报告原因；只有 create 行会在确认时落库。
 */
export async function evaluateCatalogRows(
  db: Database,
  kind: MasterCatalogImportKind,
  rows: ParsedImportRow[],
): Promise<{ rows: EvaluatedRow[]; skipped: number }> {
  const existing = await existingKeys(db, kind);
  const planned = new Map<string, number>();
  const out: EvaluatedRow[] = [];
  let skipped = 0;

  for (const parsed of rows) {
    const cells = parsed.cells;
    const payload = payloadOf(cells);
    const fail = (message: string) => {
      out.push({ rowNo: parsed.rowNo, action: 'error', message: clip(message), payload });
    };
    const skip = (message: string) => {
      skipped += 1;
      out.push({ rowNo: parsed.rowNo, action: 'skip', message: clip(message), payload });
    };
    if (kind === 'categories') {
      const code = cells['编码'] ?? '';
      if (!code) {
        fail('编码为空');
        continue;
      }
      if (!/^[a-zA-Z0-9_-]+$/.test(code) || code.length > 64) {
        fail('编码只能用字母、数字、下划线或短横线，且不超过 64 个字符');
        continue;
      }
    }
    const name = kind === 'vehicles' ? cells['车牌'] ?? '' : cells['名称'] ?? '';
    if (!name) {
      fail(kind === 'vehicles' ? '车牌为空' : '名称为空');
      continue;
    }
    if (kind === 'vehicles') {
      const plate = plateSchema.safeParse(name);
      if (!plate.success) {
        fail('车牌格式不正确（不能只有空白或符号）');
        continue;
      }
    }
    const over = textIssue(cells);
    if (over) {
      fail(over);
      continue;
    }
    if (kind !== 'vehicles' && (cells['电话'] || cells['地址']) && !cells['联系人']) {
      fail('这一行填了电话或地址，请补填联系人姓名。');
      continue;
    }
    const key = keyOf(kind, cells);
    const duplicateRow = planned.get(key);
    if (duplicateRow) {
      skip(`与第 ${duplicateRow} 行重复：${kind === 'vehicles' ? '车牌' : kind === 'categories' ? '编码' : '名称'}`);
      continue;
    }
    if (existing.has(key)) {
      skip(catalogImportSpecs[kind].duplicateMessage);
      continue;
    }
    planned.set(key, parsed.rowNo);
    out.push({ rowNo: parsed.rowNo, action: 'create', payload });
  }
  return { rows: out, skipped };
}
