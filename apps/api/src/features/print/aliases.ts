import { randomBytes } from 'node:crypto';
import ExcelJS from 'exceljs';
import {
  PRINT_ALIAS_IMPORT_MAX_ROWS,
  PRINT_ALIAS_PREVIEW_TTL_MS,
  PRINT_TEXT,
  printAliasImportCommitInputSchema,
  printAliasImportPreviewInputSchema,
  printAliasListQuerySchema,
  printAliasObjectTypeLabels,
  printAliasSaveSchema,
  type PrintAliasImportCommit,
  type PrintAliasImportPreview,
  type PrintAliasImportPreviewInput,
  type PrintAliasItem,
  type PrintAliasObjectType,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { sqlDate } from '../../db/dates.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { hash } from '../../shared/hash.ts';
import { requirePrint } from './templates.ts';

async function requireOwner(db: Database, code: string): Promise<{ code: string; name: string }> {
  const row = await db.get('SELECT code,name FROM master_owners WHERE code=?', [code]);
  if (!row) throw new AppError('PRINT_OWNER_NOT_FOUND', PRINT_TEXT.ownerNotFound, 422);
  return { code: String(row.code), name: String(row.name) };
}

interface ResolvedObject {
  code: string;
  label: string;
}

interface ResolveIssue {
  issue: string;
}

async function resolveObject(
  db: Database,
  ownerCode: string,
  objectType: PrintAliasObjectType,
  input: { objectCode?: string; objectName?: string },
): Promise<ResolvedObject | ResolveIssue> {
  const lookup = async (column: 'code' | 'name' | 'identifier', value: string) => {
    if (objectType === 'warehouse') {
      const where = column === 'name' ? 'name=?' : column === 'code' ? 'code=?' : '(code=? OR name=?)';
      const rows = await db.all(
        `SELECT code,name FROM master_warehouses WHERE source_del_flag=0 AND ${where}`,
        column === 'identifier' ? [value, value] : [value],
      );
      return rows.map((row) => ({ code: String(row.code), label: String(row.name) }));
    }
    if (objectType === 'customer') {
      const where = column === 'name' ? 'name=?' : column === 'code' ? 'code=?' : '(code=? OR name=?)';
      const rows = await db.all(
        `SELECT code,name FROM master_customers WHERE source_del_flag=0 AND ${where}`,
        column === 'identifier' ? [value, value] : [value],
      );
      return rows.map((row) => ({ code: String(row.code), label: String(row.name) }));
    }
    const where =
      column === 'name'
        ? 'name=?'
        : column === 'code'
          ? 'code=?'
          : '(id=? OR code=?)';
    const rows = await db.all(
      `SELECT id,code,name,model FROM master_products WHERE owner_code=? AND source_del_flag=0 AND ${where}`,
      column === 'identifier' ? [ownerCode, value, value] : [ownerCode, value],
    );
    return rows.map((row) => ({
      code: String(row.id),
      label: `${String(row.name)}${row.model ? `（${String(row.model)}）` : ''}`,
    }));
  };
  let matches: ResolvedObject[] = [];
  if (input.objectCode) {
    if (objectType === 'product') matches = await lookup('identifier', input.objectCode);
    else matches = await lookup('code', input.objectCode);
    if (!matches.length) return { issue: '未找到需要设置打印别名的资料，或资料不属于所选货主' };
  } else if (input.objectName) {
    matches = await lookup('name', input.objectName);
    if (!matches.length) return { issue: '按系统中的名称未找到对应资料' };
    if (matches.length > 1) return { issue: '该名称对应多条资料，请填写对象标识' };
  } else {
    return { issue: '对象标识或对象名称至少填写一项' };
  }
  return matches[0]!;
}

function isIssue(value: ResolvedObject | ResolveIssue): value is ResolveIssue {
  return 'issue' in value;
}

async function aliasItems(db: Database, where: string, values: string[]): Promise<PrintAliasItem[]> {
  const rows = await db.all(
    `SELECT a.*,o.name AS owner_name,
       CASE a.object_type
         WHEN 'warehouse' THEN COALESCE(w.name,a.object_code)
         WHEN 'customer' THEN COALESCE(c.name,a.object_code)
         ELSE COALESCE(CONCAT(p.name,IF(p.model IS NULL OR p.model='','',CONCAT('（',p.model,'）'))),a.object_code)
       END AS object_name
     FROM print_aliases a
     JOIN master_owners o ON o.code=a.owner_code
     LEFT JOIN master_warehouses w ON a.object_type='warehouse' AND w.code=a.object_code
     LEFT JOIN master_customers c ON a.object_type='customer' AND c.code=a.object_code
     LEFT JOIN master_products p ON a.object_type='product' AND p.id=a.object_code
     ${where ? `WHERE ${where}` : ''}
     ORDER BY a.owner_code,a.object_type,a.alias,a.object_code`,
    values,
  );
  return rows.map((row) => {
    const type = String(row.object_type) as PrintAliasObjectType;
    return {
      ownerCode: String(row.owner_code),
      ownerName: String(row.owner_name),
      objectType: type,
      objectTypeLabel: printAliasObjectTypeLabels[type],
      objectCode: String(row.object_code),
      objectName: String(row.object_name ?? row.object_code),
      alias: String(row.alias),
      enabled: Number(row.enabled) === 1,
      updatedAt: new Date(String(row.updated_at).replace(' ', 'T') + 'Z').toISOString(),
    };
  });
}

export async function listAliases(db: Database, rawQuery: unknown) {
  await requirePrint(db);
  const query = printAliasListQuerySchema.parse(rawQuery ?? {});
  const where: string[] = [];
  const values: string[] = [];
  if (query.ownerCode) {
    where.push('a.owner_code=?');
    values.push(query.ownerCode);
  }
  if (query.objectType) {
    where.push('a.object_type=?');
    values.push(query.objectType);
  }
  return { items: await aliasItems(db, where.join(' AND '), values) };
}

export async function saveAlias(db: Database, raw: unknown, actor: Actor, mode: 'create' | 'update') {
  await requirePrint(db);
  const input = printAliasSaveSchema.parse(raw) as {
    ownerCode: string;
    objectType: PrintAliasObjectType;
    objectCode: string;
    alias: string;
    enabled: boolean;
  };
  const owner = await requireOwner(db, input.ownerCode);
  const resolved = await resolveObject(db, input.ownerCode, input.objectType, { objectCode: input.objectCode });
  if (isIssue(resolved)) throw new AppError('PRINT_ALIAS_OBJECT_NOT_FOUND', resolved.issue, 422);
  return db.transaction(async (tx) => {
    const existing = await tx.get(
      'SELECT * FROM print_aliases WHERE owner_code=? AND object_type=? AND object_code=?',
      [input.ownerCode, input.objectType, resolved.code],
    );
    if (mode === 'create' && existing)
      throw new AppError('PRINT_ALIAS_DUPLICATE', PRINT_TEXT.aliasDuplicate, 409);
    if (mode === 'update' && !existing)
      throw new AppError('PRINT_ALIAS_NOT_FOUND', PRINT_TEXT.aliasNotFound, 404);
    if (existing) {
      await tx.run(
        `UPDATE print_aliases SET alias=?,enabled=?,updated_by=?,updated_at=UTC_TIMESTAMP(3)
         WHERE owner_code=? AND object_type=? AND object_code=?`,
        [input.alias, input.enabled ? 1 : 0, actor.username, input.ownerCode, input.objectType, resolved.code],
      );
    } else {
      await tx.run(
        `INSERT INTO print_aliases(owner_code,object_type,object_code,alias,enabled,updated_by,updated_at)
         VALUES(?,?,?,?,?,?,UTC_TIMESTAMP(3))`,
        [input.ownerCode, input.objectType, resolved.code, input.alias, input.enabled ? 1 : 0, actor.username],
      );
    }
    await audit(tx, actor, {
      action: 'print.alias.save',
      targetId: `${input.ownerCode}:${input.objectType}:${resolved.code}`,
      before: existing
        ? {
            ownerName: owner.name,
            objectType: input.objectType,
            objectName: resolved.label,
            alias: String(existing.alias),
            enabled: Number(existing.enabled) === 1,
          }
        : null,
      after: {
        ownerName: owner.name,
        objectType: input.objectType,
        objectName: resolved.label,
        alias: input.alias,
        enabled: input.enabled,
      },
    });
    const items = await aliasItems(
      tx,
      'a.owner_code=? AND a.object_type=? AND a.object_code=?',
      [input.ownerCode, input.objectType, resolved.code],
    );
    return items[0]!;
  });
}

export async function previewAliasImport(
  db: Database,
  raw: unknown,
  actor: Actor,
): Promise<PrintAliasImportPreview> {
  await requirePrint(db);
  const input = printAliasImportPreviewInputSchema.parse(raw) as PrintAliasImportPreviewInput;
  const owner = await requireOwner(db, input.ownerCode);
  const existingRows = await db.all(
    'SELECT object_code,alias,enabled FROM print_aliases WHERE owner_code=? AND object_type=?',
    [input.ownerCode, input.objectType],
  );
  const existing = new Map(
    existingRows.map((row) => [String(row.object_code), { alias: String(row.alias), enabled: Number(row.enabled) === 1 }]),
  );
  const rows: PrintAliasImportPreview['rows'] = [];
  const normalized: Array<{ rowNo: number; objectCode: string; alias: string; enabled: boolean; action: string }> = [];
  const duplicateByKey = new Map<string, number[]>();
  for (let index = 0; index < input.rows.length; index += 1) {
    const row = input.rows[index]!;
    const resolved = await resolveObject(db, input.ownerCode, input.objectType, {
      ...(row.objectCode ? { objectCode: row.objectCode } : {}),
      ...(row.objectName ? { objectName: row.objectName } : {}),
    });
    const issues: string[] = [];
    if (isIssue(resolved)) issues.push(resolved.issue);
    else {
      const key = resolved.code;
      duplicateByKey.set(key, [...(duplicateByKey.get(key) ?? []), index]);
      const current = existing.get(resolved.code);
      const action = !current
        ? 'create'
        : current.alias === row.alias.trim() && current.enabled === row.enabled
          ? 'noop'
          : 'update';
      normalized.push({
        rowNo: index + 1,
        objectCode: resolved.code,
        alias: row.alias.trim(),
        enabled: row.enabled,
        action,
      });
      rows.push({
        rowNo: index + 1,
        objectCode: resolved.code,
        objectName: resolved.label,
        alias: row.alias.trim(),
        enabled: row.enabled,
        action: action as 'create' | 'update' | 'noop',
        issues,
      });
      continue;
    }
    normalized.push({ rowNo: index + 1, objectCode: row.objectCode ?? '', alias: row.alias.trim(), enabled: row.enabled, action: 'error' });
    rows.push({
      rowNo: index + 1,
      objectCode: row.objectCode ?? null,
      objectName: row.objectName ?? null,
      alias: row.alias.trim(),
      enabled: row.enabled,
      action: 'error',
      issues,
    });
  }
  for (const [, indices] of duplicateByKey) {
    if (indices.length < 2) continue;
    for (const index of indices) {
      const target = rows.find((row) => row.rowNo === index + 1);
      if (target) {
        target.action = 'error';
        (target.issues as string[]).push(`同一对象在导入中重复（第 ${indices.map((i) => i + 1).join('、')} 行）`);
      }
    }
  }
  const valid = rows.length > 0 && rows.every((row) => row.issues.length === 0 && row.action !== 'error');
  const token = randomBytes(32).toString('hex');
  const fingerprint = hash(
    JSON.stringify({
      ownerCode: input.ownerCode,
      objectType: input.objectType,
      rows: input.rows.map((row) => ({
        objectCode: row.objectCode ?? null,
        objectName: row.objectName ?? null,
        alias: row.alias.trim(),
        enabled: row.enabled,
      })),
    }),
  );
  const now = Date.now();
  const expiresAt = sqlDate(new Date(now + PRINT_ALIAS_PREVIEW_TTL_MS).toISOString());
  await db.transaction(async (tx) => {
    await tx.run('DELETE FROM print_alias_import_previews WHERE expires_at<=? OR consumed_at IS NOT NULL', [
      sqlDate(new Date(now).toISOString()),
    ]);
    await tx.run(
      `INSERT INTO print_alias_import_previews(token,fingerprint,owner_code,object_type,rows_json,issues_json,valid,created_by,created_at,expires_at,consumed_at)
       VALUES(?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3),?,NULL)`,
      [
        token,
        fingerprint,
        input.ownerCode,
        input.objectType,
        JSON.stringify({ rows: rows.map((row) => ({ ...row })), normalized, ownerName: owner.name }),
        JSON.stringify([]),
        valid ? 1 : 0,
        actor.username,
        expiresAt,
      ],
    );
  });
  return {
    previewToken: token,
    fingerprint,
    valid,
    expiresAt: new Date(now + PRINT_ALIAS_PREVIEW_TTL_MS).toISOString(),
    rows,
    issues: rows.length > PRINT_ALIAS_IMPORT_MAX_ROWS ? ['导入行数超过上限'] : [],
  };
}

export async function commitAliasImport(
  db: Database,
  raw: unknown,
  actor: Actor,
): Promise<PrintAliasImportCommit> {
  await requirePrint(db);
  const rawFingerprint =
    raw && typeof raw === 'object' ? (raw as { fingerprint?: unknown }).fingerprint : undefined;
  if (typeof rawFingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(rawFingerprint))
    throw new AppError('PRINT_ALIAS_FINGERPRINT_REQUIRED', PRINT_TEXT.aliasFingerprintRequired, 422);
  const input = printAliasImportCommitInputSchema.parse(raw ?? {});
  return db.transaction(async (tx) => {
    const preview = await tx.get('SELECT * FROM print_alias_import_previews WHERE token=?', [input.previewToken]);
    const now = Date.now();
    if (
      !preview ||
      preview.consumed_at != null ||
      Date.parse(String(preview.expires_at).replace(' ', 'T') + 'Z') <= now ||
      String(preview.fingerprint) !== input.fingerprint
    )
      throw new AppError('PRINT_ALIAS_PREVIEW_EXPIRED', PRINT_TEXT.aliasPreviewExpired, 409);
    if (Number(preview.valid) !== 1) throw new AppError('PRINT_ALIAS_IMPORT_INVALID', PRINT_TEXT.aliasImportInvalid, 422);
    const payload = (typeof preview.rows_json === 'string'
      ? JSON.parse(preview.rows_json)
      : preview.rows_json) as {
      rows: PrintAliasImportPreview['rows'];
      normalized: Array<{ rowNo: number; objectCode: string; alias: string; enabled: boolean; action: string }>;
      ownerName: string;
    };
    const owner = await requireOwner(tx, String(preview.owner_code));
    const objectType = String(preview.object_type) as PrintAliasObjectType;
    // 提交时重新核对对象仍然存在，失败整版不生效。
    for (const row of payload.normalized) {
      const resolved = await resolveObject(tx, String(preview.owner_code), objectType, { objectCode: row.objectCode });
      if (isIssue(resolved))
        throw new AppError('PRINT_ALIAS_IMPORT_INVALID', `${PRINT_TEXT.aliasImportInvalid}（第 ${row.rowNo} 行：${resolved.issue}）`, 422);
    }
    let created = 0;
    let updated = 0;
    let unchanged = 0;
    for (const row of payload.normalized) {
      if (row.action === 'create') created += 1;
      else if (row.action === 'update') updated += 1;
      else unchanged += 1;
      await tx.run(
        `INSERT INTO print_aliases(owner_code,object_type,object_code,alias,enabled,updated_by,updated_at)
         VALUES(?,?,?,?,?,?,UTC_TIMESTAMP(3))
         ON DUPLICATE KEY UPDATE alias=VALUES(alias),enabled=VALUES(enabled),updated_by=VALUES(updated_by),updated_at=UTC_TIMESTAMP(3)`,
        [String(preview.owner_code), objectType, row.objectCode, row.alias, row.enabled ? 1 : 0, actor.username],
      );
    }
    await tx.run('UPDATE print_alias_import_previews SET consumed_at=UTC_TIMESTAMP(3) WHERE token=?', [
      input.previewToken,
    ]);
    await audit(tx, actor, {
      action: 'print.alias.import',
      targetId: String(preview.owner_code),
      before: null,
      after: {
        ownerName: owner.name,
        objectType,
        applied: payload.normalized.length,
        created,
        updated,
      },
    });
    return { applied: payload.normalized.length, created, updated, unchanged };
  });
}

export async function aliasImportTemplate(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = '茂智腈纶仓';
  const sheet = workbook.addWorksheet('打印别名导入', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = [
    { header: '对象标识', key: 'objectCode', width: 40 },
    { header: '对象名称', key: 'objectName', width: 32 },
    { header: '对外叫法', key: 'alias', width: 32 },
    { header: '是否启用', key: 'enabled', width: 12 },
  ];
  sheet.getRow(1).font = { bold: true };
  const guide = workbook.addWorksheet('填写说明');
  guide.columns = [{ header: '说明', key: 'text', width: 100 }];
  guide.addRow({ text: '1. 先选择货主与对象类型（仓库/客户/商品）；同一货主同一对象只保留一条别名记录。' });
  guide.addRow({ text: '2. 对象标识与对象名称至少填写一项；对象名称匹配到多个对象时请填写对象标识。' });
  guide.addRow({ text: '3. 对外叫法必填，最多 200 字符；是否启用填写“是”或“否”，留空按启用处理。' });
  guide.addRow({ text: '4. 导入分两段：先全表检查预览（不写生效别名），确认后整批原子写入并记操作审计。' });
  guide.addRow({ text: '5. 别名只影响打印与模板导出；页面、库存、报表、明细数据导出仍显示系统中的名称。' });
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
