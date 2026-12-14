import { Router } from 'express';
import { z } from 'zod';
import {
  statementCoverageQuerySchema,
  statementGenerateInputSchema,
  statementListQuerySchema,
  statementPrintInputSchema,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { actorFrom, ok, requireChannel, requireRole } from '../../middleware/http.ts';
import { generateStatements } from './generate.ts';
import { printStatement } from './print.ts';
import { readStatementDetail, readStatementList } from './read.ts';
import { readStatementCoverage } from './coverage.ts';

export function statementRouter(db: Database, origins: string[]): Router {
  const router = Router();
  const web = requireChannel('web', origins);
  // P52-7：月单查询/重印所有角色可用；生成（原版/更正版）仅管理员。
  const admin = requireRole('admin');
  const idempotencyKey = (value: string | undefined) => z.uuid().parse(value);
  router.get('/statements', web, async (req, res) =>
    ok(
      res,
      await db.readSnapshot((tx) =>
        readStatementList(tx, statementListQuerySchema.parse(req.query)),
      ),
    ),
  );
  // P18：覆盖概览只读；admin/operator 同权，必须在 /statements/:id 之前注册。
  router.get('/statements/coverage', web, async (req, res) =>
    ok(
      res,
      await db.readSnapshot((tx) =>
        readStatementCoverage(tx, statementCoverageQuerySchema.parse(req.query)),
      ),
    ),
  );
  router.get('/statements/:id', web, async (req, res) =>
    ok(res, await db.readSnapshot((tx) => readStatementDetail(tx, String(req.params.id)))),
  );
  router.post('/statements/generate', web, admin, async (req, res) =>
    ok(
      res,
      await generateStatements(db, {
        input: statementGenerateInputSchema.parse(req.body),
        key: idempotencyKey(req.get('idempotency-key')),
        actor: actorFrom(res),
      }),
    ),
  );
  router.post('/statements/:id/print', web, async (req, res) =>
    ok(
      res,
      await printStatement(db, String(req.params.id), statementPrintInputSchema.parse(req.body ?? {}), actorFrom(res)),
    ),
  );
  return router;
}
