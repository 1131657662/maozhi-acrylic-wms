import type { Database, Row } from '../../db/mysql.ts';
import { ownerHead } from './repository.ts';
import { loadProducts } from './p24/products.ts';
import { sourceGroupKeyHash, sourceKeyDefinitionJson, type RuleConfig } from './p24/source.ts';

export type KeyMigrationConflictReason =
  | 'product_conflict'
  | 'mixed_mapping'
  | 'invalid_target'
  | 'existing_memory_conflict';

export interface KeyMigrationConflict {
  newKey: string;
  oldKeyCount: number;
  barcodes: number;
  reason: KeyMigrationConflictReason;
  sourceFields: Record<string, string | null>;
  productIds: string[];
}

export interface KeyMigrationSafeWrite {
  newKey: string;
  productId: string;
  barcodes: number;
  fields: Record<string, string | null>;
  oldKeys: string[];
}

export interface KeyMigrationPlan {
  currentVersionId: number | null;
  currentOwnerVersionNo: number | null;
  totalOldGroups: number;
  totalNewGroups: number;
  totalBarcodes: number;
  computableOldGroups: number;
  splits: { oldGroups: number; newGroups: number; barcodes: number };
  merges: { newGroups: number; oldGroups: number; barcodes: number };
  safeGroups: number;
  safeBarcodes: number;
  conflictGroups: number;
  conflictBarcodes: number;
  unmappedGroups: number;
  unmappedBarcodes: number;
  unmappableGroups: number;
  unmappableBarcodes: number;
  conflicts: KeyMigrationConflict[];
  conflictsTruncated: boolean;
  safeWrites: KeyMigrationSafeWrite[];
}

interface EntryInfo {
  barcode: string;
  oldKey: string;
  fields: Record<string, string | null> | null;
  productId: string | null;
}

interface OldGroup {
  key: string;
  entries: EntryInfo[];
  unmappable: boolean;
  products: Set<string>;
  newKeys: Set<string>;
}

interface NewGroup {
  newKey: string;
  entries: EntryInfo[];
  oldKeys: Set<string>;
  products: Set<string>;
  hasUnmappedOld: boolean;
  fields: Record<string, string | null>;
}

const MAX_CONFLICT_SAMPLES = 200;

function parseFields(row: Row): Record<string, string | null> | null {
  const raw = row.source_fields_json;
  if (raw === null || raw === undefined) return null;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const result: Record<string, string | null> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      result[key] = value === null || value === undefined ? null : String(value);
    }
    return result;
  } catch {
    return null;
  }
}

/**
 * 规则来源键变化影响预演（只读，不写映射/不改目录）。
 * 旧键组来自货主当前已发布 head 的 entries.source_group_key/source_fields_json；
 * 无 source_fields_json 的旧组/条目整组不可计算（不猜测），按 unmappable 计数。
 */
export async function computeKeyMigrationPlan(
  db: Database,
  input: { ownerCode: string; targetConfig: RuleConfig },
): Promise<KeyMigrationPlan> {
  const head = await ownerHead(db, input.ownerCode);
  let entries: EntryInfo[] = [];
  let currentVersionId: number | null = null;
  let currentOwnerVersionNo: number | null = null;
  if (head) {
    currentVersionId = head.versionId;
    const version = await db.get('SELECT owner_version_no FROM catalog_versions WHERE version_id=?', [head.versionId]);
    currentOwnerVersionNo = version ? Number(version.owner_version_no) || null : null;
    const rows = await db.all(
      `SELECT barcode,source_group_key,source_fields_json,product_id FROM catalog_entries
       WHERE version_id=? ORDER BY barcode`,
      [head.versionId],
    );
    entries = rows.map((row) => {
      const barcode = String(row.barcode);
      const rawKey = row.source_group_key === null || row.source_group_key === undefined ? '' : String(row.source_group_key);
      return {
        barcode,
        oldKey: rawKey || `legacy:${barcode}`,
        fields: parseFields(row),
        productId: row.product_id === null || row.product_id === undefined ? null : String(row.product_id),
      };
    });
  }
  const products = await loadProducts(db, input.ownerCode);
  const productById = new Map(products.map((product) => [product.id, product]));
  const memoryRows = await db.all(
    'SELECT source_key_sha256,product_id,mapping_status FROM catalog_group_mappings WHERE owner_code=?',
    [input.ownerCode],
  );
  const memory = new Map(
    memoryRows.map((row) => [
      String(row.source_key_sha256),
      {
        productId: row.product_id === null || row.product_id === undefined ? null : String(row.product_id),
        status: String(row.mapping_status),
      },
    ]),
  );

  const oldGroups = new Map<string, OldGroup>();
  for (const entry of entries) {
    const group = oldGroups.get(entry.oldKey) ?? {
      key: entry.oldKey,
      entries: [],
      unmappable: false,
      products: new Set<string>(),
      newKeys: new Set<string>(),
    };
    group.entries.push(entry);
    if (!entry.fields) group.unmappable = true;
    oldGroups.set(entry.oldKey, group);
  }
  for (const group of oldGroups.values()) {
    if (group.unmappable) continue;
    for (const entry of group.entries) if (entry.productId) group.products.add(entry.productId);
    const memoryProduct = memory.get(group.key);
    if (memoryProduct?.status === 'confirmed' && memoryProduct.productId) group.products.add(memoryProduct.productId);
  }

  let unmappableGroups = 0;
  let unmappableBarcodes = 0;
  let computableOldGroups = 0;
  for (const group of oldGroups.values()) {
    if (group.unmappable) {
      unmappableGroups += 1;
      unmappableBarcodes += group.entries.length;
      continue;
    }
    computableOldGroups += 1;
  }

  // 计算每个可计算旧组的新键（逐条码），并记录 1→N 分裂。
  const oldGroupNewKeys = new Map<string, Set<string>>();
  for (const group of oldGroups.values()) {
    if (group.unmappable) continue;
    const keys = new Set<string>();
    for (const entry of group.entries) {
      const newKey = sourceGroupKeyHash(input.targetConfig.sourceKey, input.targetConfig.normalization, entry.fields!);
      group.newKeys.add(newKey);
      keys.add(newKey);
    }
    oldGroupNewKeys.set(group.key, keys);
  }

  // 聚合新键组（同新键可来自多个旧组；每个旧组的全部条目商品集合并入）。
  const newGroups = new Map<string, NewGroup>();
  for (const group of oldGroups.values()) {
    if (group.unmappable) continue;
    for (const entry of group.entries) {
      const newKey = sourceGroupKeyHash(input.targetConfig.sourceKey, input.targetConfig.normalization, entry.fields!);
      let target = newGroups.get(newKey);
      if (!target) {
        target = {
          newKey,
          entries: [],
          oldKeys: new Set<string>(),
          products: new Set<string>(),
          hasUnmappedOld: false,
          fields: entry.fields!,
        };
        newGroups.set(newKey, target);
      }
      target.entries.push(entry);
      target.oldKeys.add(group.key);
    }
  }
  for (const group of oldGroups.values()) {
    if (group.unmappable) continue;
    for (const newKey of group.newKeys) {
      const target = newGroups.get(newKey);
      if (!target) continue;
      for (const productId of group.products) target.products.add(productId);
      if (group.products.size === 0) target.hasUnmappedOld = true;
    }
  }

  let splitOldGroups = 0;
  let splitBarcodes = 0;
  const splitNewKeys = new Set<string>();
  for (const group of oldGroups.values()) {
    if (group.unmappable) continue;
    if (group.newKeys.size > 1) {
      splitOldGroups += 1;
      splitBarcodes += group.entries.length;
      for (const key of group.newKeys) splitNewKeys.add(key);
    }
  }
  let mergeNewGroups = 0;
  let mergeBarcodes = 0;
  const mergedOldKeys = new Set<string>();
  for (const group of newGroups.values()) {
    if (group.oldKeys.size > 1) {
      mergeNewGroups += 1;
      mergeBarcodes += group.entries.length;
      for (const key of group.oldKeys) mergedOldKeys.add(key);
    }
  }

  let safeGroups = 0;
  let safeBarcodes = 0;
  let conflictGroups = 0;
  let conflictBarcodes = 0;
  let unmappedGroups = 0;
  let unmappedBarcodes = 0;
  let conflictCount = 0;
  let conflictsTruncated = false;
  const conflicts: KeyMigrationConflict[] = [];
  const safeWrites: KeyMigrationSafeWrite[] = [];
  const pushConflict = (
    group: NewGroup,
    reason: KeyMigrationConflictReason,
    productIds: string[],
  ): void => {
    conflictCount += 1;
    if (conflicts.length < MAX_CONFLICT_SAMPLES)
      conflicts.push({
        newKey: group.newKey,
        oldKeyCount: group.oldKeys.size,
        barcodes: group.entries.length,
        reason,
        sourceFields: group.fields,
        productIds,
      });
    else conflictsTruncated = true;
  };

  for (const group of newGroups.values()) {
    const productIds = [...group.products].sort();
    if (group.products.size > 1) {
      conflictGroups += 1;
      conflictBarcodes += group.entries.length;
      pushConflict(group, 'product_conflict', productIds);
      continue;
    }
    if (group.products.size === 1 && group.hasUnmappedOld) {
      conflictGroups += 1;
      conflictBarcodes += group.entries.length;
      pushConflict(group, 'mixed_mapping', productIds);
      continue;
    }
    if (group.products.size === 0) {
      unmappedGroups += 1;
      unmappedBarcodes += group.entries.length;
      continue;
    }
    const productId = productIds[0]!;
    const product = productById.get(productId);
    if (!product || !product.active || product.deleted || product.ownerCode !== input.ownerCode) {
      conflictGroups += 1;
      conflictBarcodes += group.entries.length;
      pushConflict(group, 'invalid_target', productIds);
      continue;
    }
    const existing = memory.get(group.newKey);
    if (existing && existing.productId !== productId) {
      conflictGroups += 1;
      conflictBarcodes += group.entries.length;
      pushConflict(group, 'existing_memory_conflict', [productId, existing.productId ?? '']);
      continue;
    }
    safeGroups += 1;
    safeBarcodes += group.entries.length;
    safeWrites.push({
      newKey: group.newKey,
      productId,
      barcodes: group.entries.length,
      fields: group.fields,
      oldKeys: [...group.oldKeys],
    });
  }

  return {
    currentVersionId,
    currentOwnerVersionNo,
    totalOldGroups: oldGroups.size,
    totalNewGroups: newGroups.size,
    totalBarcodes: entries.length,
    computableOldGroups,
    splits: { oldGroups: splitOldGroups, newGroups: splitNewKeys.size, barcodes: splitBarcodes },
    merges: { newGroups: mergeNewGroups, oldGroups: mergedOldKeys.size, barcodes: mergeBarcodes },
    safeGroups,
    safeBarcodes,
    conflictGroups,
    conflictBarcodes,
    unmappedGroups,
    unmappedBarcodes,
    unmappableGroups,
    unmappableBarcodes,
    conflicts,
    conflictsTruncated,
    safeWrites,
  };
}

/**
 * 在规则启用事务内迁移“无冲突且旧组全部条目同一有效商品”的新键全局映射；
 * 旧键记忆保留不删；mapping_source='key_migration'，confirmed_version_id=当前已发布 head。
 */
export async function migrateSafeGroupMappings(
  tx: Database,
  plan: KeyMigrationPlan,
  input: { ownerCode: string; targetConfig: RuleConfig; currentVersionId: number | null; actorUsername: string },
): Promise<{ groups: number; barcodes: number }> {
  if (!input.currentVersionId) return { groups: 0, barcodes: 0 };
  let groups = 0;
  let barcodes = 0;
  for (const write of plan.safeWrites) {
    const sourceKeyJson = sourceKeyDefinitionJson(
      input.targetConfig.sourceKey,
      input.targetConfig.normalization,
      write.fields,
    );
    await tx.run(
      `INSERT INTO catalog_group_mappings(owner_code,source_key_sha256,source_key_json,product_id,mapping_status,mapping_source,confirmed_by,confirmed_at,confirmed_version_id,revision)
       VALUES(?,?,?,?,'confirmed','key_migration',?,UTC_TIMESTAMP(3),?,1)
       ON DUPLICATE KEY UPDATE source_key_json=VALUES(source_key_json),product_id=VALUES(product_id),mapping_status='confirmed',
         mapping_source='key_migration',confirmed_by=VALUES(confirmed_by),confirmed_at=VALUES(confirmed_at),
         confirmed_version_id=VALUES(confirmed_version_id),revision=revision+1`,
      [input.ownerCode, write.newKey, sourceKeyJson, write.productId, input.actorUsername, input.currentVersionId],
    );
    groups += 1;
    barcodes += write.barcodes;
  }
  return { groups, barcodes };
}
