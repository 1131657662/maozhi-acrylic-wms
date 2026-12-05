import { randomUUID } from 'node:crypto';
import type { Database } from '../apps/api/src/db/mysql.ts';
import { reportMasters } from './report-fixtures.ts';
import { insertStockCell } from './stock-fixture.ts';

export async function seedReportPerformance(db: Database, count: number): Promise<void> {
  await reportMasters(db, 'PERF-REPORT');
  const owner = String((await db.get('SELECT code FROM master_owners WHERE is_default=1'))?.code);
  const tonne = (n: number) => (n * 0.3001).toFixed(4);
  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO stock_journal(warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,created_at,source_id,source_business_type,source_row_json,effective_date,effective_date_source)
      VALUES('PERF-REPORT',?,'PERF-REPORT',0,0,'2025-12-31 12:00:00',?,'import',?,'2025-12-31','created_at')`,
      [
        owner,
        randomUUID(),
        JSON.stringify({
          create_time: '2025-12-31 12:00:00',
          before_qty: 0,
          after_qty: 0,
          before_weight: '0.0000',
          after_weight: '0.0000',
        }),
      ],
    );
    for (let offset = 0; offset < count; offset += 1000) {
      const values: (string | number)[] = [],
        placeholders: string[] = [];
      for (let n = offset; n < Math.min(count, offset + 1000); n++) {
        placeholders.push("('PERF-REPORT',?,'PERF-REPORT',1,'0.3001','2026-01-05 12:00:00',?,'inbound',?,'2026-01-05','created_at')");
        values.push(
          owner,
          `perf-${n}`,
          JSON.stringify({
            create_time: '2026-01-05 12:00:00',
            before_qty: n,
            after_qty: n + 1,
            before_weight: tonne(n),
            after_weight: tonne(n + 1),
          }),
        );
      }
      await tx.run(
        `INSERT INTO stock_journal(warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,created_at,source_id,source_business_type,source_row_json,effective_date,effective_date_source) VALUES ${placeholders.join(',')}`,
        values,
      );
    }
    await insertStockCell(tx, {
      warehouseCode: 'PERF-REPORT',
      ownerCode: owner,
      productCode: 'PERF-REPORT',
      packages: count,
      tonnes: tonne(count),
      sourceRowJson: JSON.stringify({ stock_qty: count, stock_weight: tonne(count) }),
    });
  });
}
