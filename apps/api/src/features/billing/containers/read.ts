import type { Database } from '../../../db/mysql.ts';
import { collectContainerUnits, containerApi } from './collect.ts';

export async function listContainerCharges(db: Database, query: {
  ownerCode?: string | undefined; fromDate?: string | undefined; toDate?: string | undefined;
  status?: string | undefined; page: number; pageSize: number;
}) {
  const units = await collectContainerUnits(db, query);
  const filtered = query.status ? units.filter((unit) => unit.status === query.status) : units;
  const start = (query.page - 1) * query.pageSize;
  return {
    items: filtered.slice(start, start + query.pageSize).map(containerApi),
    total: filtered.length, page: query.page, pageSize: query.pageSize,
  };
}
export async function findContainerUnit(db: Database, id: string) {
  const persisted = await db.get('SELECT owner_code AS ownerCode,business_date AS businessDate FROM billing_container_charges WHERE id=?', [id]);
  const units = await collectContainerUnits(db, persisted ? {
    ownerCode: String(persisted.ownerCode), fromDate: String(persisted.businessDate), toDate: String(persisted.businessDate),
  } : {});
  return units.find((unit) => unit.id === id);
}
