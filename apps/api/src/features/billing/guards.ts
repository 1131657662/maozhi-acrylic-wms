import type { Request } from 'express';
import { z } from 'zod';
import type { Database, Row } from '../../db/mysql.ts';
import type { Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { requireBilling } from '../../db/billing-migration.ts';

export async function billingReadyFor(db: Database): Promise<void> {
  await requireBilling(db);
}
export function requireAdmin(actor: Actor): void {
  if (actor.role !== 'admin') throw new AppError('ROLE_NOT_ALLOWED', '仅管理员可执行计费维护、确认、更正或收费仓指派', 403);
}
export function idempotencyKey(req: Request): string {
  const raw = req.get('idempotency-key');
  if (!raw || !/^[A-Za-z0-9_-]{8,128}$/.test(raw))
    throw new AppError('BILLING_IDEMPOTENCY_REQUIRED', '写请求必须携带有效的幂等键（Idempotency-Key）', 422);
  return raw;
}
export function uuidOrThrow(value: unknown, message = '资源标识格式不正确'): string {
  try {
    return z.uuid().parse(value);
  } catch {
    throw new AppError('BILLING_ID_INVALID', message, 422);
  }
}
export async function ownerRow(db: Database, code: string, activeOnly = false): Promise<Row> {
  const row = await db.get('SELECT code,name,active FROM master_owners WHERE code=?', [code]);
  if (!row || (activeOnly && Number(row.active) !== 1))
    throw new AppError('BILLING_OWNER_NOT_FOUND', '货主不存在或已停用', 422);
  return row;
}
export async function warehouseRow(db: Database, code: string, activeOnly = false): Promise<Row> {
  const row = await db.get('SELECT code,name,active FROM master_warehouses WHERE code=?', [code]);
  if (!row || (activeOnly && Number(row.active) !== 1))
    throw new AppError('BILLING_WAREHOUSE_NOT_FOUND', '仓库不存在或已停用', 422);
  return row;
}
export function boolOf(value: unknown): boolean {
  return Number(value) === 1;
}
export function boolDb(value: boolean): number {
  return value ? 1 : 0;
}
export function nullableText(value: unknown): string | null {
  return value == null ? null : String(value);
}
export function textOf(value: unknown, fallback = ''): string {
  return value == null ? fallback : String(value);
}
export function jsonOf(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}
export function isoOf(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(text)) {
    return `${text.replace(' ', 'T')}${text.includes('.') ? 'Z' : '.000Z'}`;
  }
  return text;
}
export function normalizeContainerNo(value: string): string {
  return value.trim().replace(/[a-z]/g, (char) => char.toUpperCase());
}
