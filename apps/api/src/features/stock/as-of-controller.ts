import type { Request, Response } from 'express';
import { stockAsOfExportQuerySchema, stockAsOfQuerySchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { ok } from '../../middleware/http.ts';
import { readStockAsOf } from './as-of.ts';
import { exportStockAsOf, previewStockAsOf } from './as-of-export.ts';

export function stockAsOfController(db: Database) {
  return {
    read: async (req: Request, res: Response): Promise<void> => {
      ok(res, await readStockAsOf(db, stockAsOfQuerySchema.parse(req.query)));
    },
    export: async (req: Request, res: Response): Promise<void> => {
      const file = await exportStockAsOf(db, stockAsOfExportQuerySchema.parse(req.query));
      res.set('Cache-Control', 'no-store').attachment(file.filename).type(file.mediaType).send(file.buffer);
    },
    // P17：只读预览，返回文件名/范围/行数/货主数与同一 versionToken；不生成文件、不写审计。
    preview: async (req: Request, res: Response): Promise<void> => {
      ok(res, await previewStockAsOf(db, stockAsOfExportQuerySchema.parse(req.query)));
    },
  };
}
