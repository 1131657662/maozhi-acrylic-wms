import express from 'express';
import { z } from 'zod';
import {
  catalogBarcodeQuerySchema,
  catalogDiffQuerySchema,
  catalogExportQuerySchema,
  catalogOwnerCodeSchema,
  catalogPublishInputSchema,
  catalogSearchQuerySchema,
  catalogCopyInputSchema,
  idSchema,
  sessionSchema,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { actorFrom, ok, requireChannel, requireRole } from '../../middleware/http.ts';
import { AppError } from '../../shared/errors.ts';
import { queryVersionDiff } from './diff-query.ts';
import { exportCatalog } from './export.ts';
import { publishCatalog } from './publish.ts';
import { assertOwnerCatalogReady, history, ownerHistory } from './repository.ts';
import { overview, manifest, versionEntries } from './read.ts';
import { lookupCatalogBarcode, searchCatalog, summarizeCatalogSpecs, traceCatalogBarcode } from './query.ts';
import { copyLegacyVersion, legacyOverview, legacyVersions, readLegacyVersion } from './legacy.ts';
import { readCatalogSource, safeDownloadName } from './source.ts';
import { factContexts } from '../scan/notices.ts';
import { attachCandidateRoutes } from './candidate-routes.ts';
import { attachP24Routes } from './p24-routes.ts';
import { p24CatalogReady } from '../../db/schema-support.ts';
import { activeRule } from './rules.ts';
import { uploadP24Catalog, uploadLegacyCatalogWithTask } from './p24-upload.ts';
import { uploadTaskResult } from './p24-tasks.ts';

const ownerCodeQuery = z.object({ ownerCode: catalogOwnerCodeSchema.optional() });
const uploadQuery = z.object({
  ownerCode: catalogOwnerCodeSchema,
  encoding: z.enum(['utf-8', 'gb18030']).optional(),
  fileName: z
    .string()
    .min(1)
    .max(255)
    .regex(/^[^/\\]+\.(txt|xlsx|csv)$/i),
  rebuildOfVersionId: z.coerce.number().int().positive().optional(),
  ruleId: z.uuid().optional(),
  importScope: z.enum(['full', 'incremental']).optional(),
});
const paging = z.object({
  afterBarcode: z.string().max(80).default(''),
  limit: z.coerce.number().int().min(1).max(1000).default(50),
});
const versionId = z.coerce.number().int().positive();
export function catalogRouter(db: Database, origins: string[], enabled: boolean): express.Router {
  const router = express.Router();
  const web = requireChannel('web', origins);
  attachOwnerRoutes(router, db, web, enabled, requireRole('admin'));
  attachLegacyRoutes(router, db, web);
  attachCandidateRoutes(router, db, web);
  attachP24Routes(router, db, web, enabled);
  attachReaders(router, db);
  return router;
}
function attachOwnerRoutes(
  router: express.Router,
  db: Database,
  web: express.RequestHandler,
  enabled: boolean,
  admin: express.RequestHandler,
): void {
  router.get('/catalog', web, async (req, res) =>
    ok(res, await overview(db, enabled, ownerCodeQuery.parse(req.query).ownerCode)),
  );
  router.get('/catalog/export', web, async (req, res) => {
    try {
      await exportCatalog(db, catalogExportQuerySchema.parse(req.query), res);
    } catch (error) {
      if (res.headersSent || res.destroyed) {
        res.destroy();
        return;
      }
      throw error;
    }
  });
  router.get('/catalog/search', web, async (req, res) =>
    ok(res, await searchCatalog(db, catalogSearchQuerySchema.parse(req.query))),
  );
  router.get('/catalog/spec-summary', web, async (req, res) =>
    ok(res, await summarizeCatalogSpecs(db, ownerCodeQuery.parse(req.query).ownerCode)),
  );
  router.get('/catalog/barcode-trace', web, async (req, res) => {
    const query = catalogBarcodeQuerySchema.parse(req.query);
    ok(res, await traceCatalogBarcode(db, query.barcode, { ownerCode: query.ownerCode }));
  });
  router.get('/catalog/lookup', web, async (req, res) => {
    const query = catalogBarcodeQuerySchema.parse(req.query);
    ok(res, await lookupCatalogBarcode(db, query.barcode, query.ownerCode));
  });
  router.get('/catalog/versions', web, async (req, res) => {
    const query = ownerCodeQuery.extend({ page: z.coerce.number().int().min(1).default(1) }).parse(req.query);
    ok(res, query.ownerCode ? await ownerHistory(db, query.ownerCode, query.page) : await history(db, query.page));
  });
  router.get('/catalog/versions/:versionId/source', web, async (req, res) => {
    await assertOwnerCatalogReady(db);
    const source = await readCatalogSource(db, versionId.parse(req.params.versionId));
    res.set('Cache-Control', 'private, no-store');
    res.set('Content-Type', 'application/octet-stream');
    res.attachment(safeDownloadName(source.name));
    res.send(source.bytes);
  });
  router.post(
    '/catalog/uploads',
    web,
    express.raw({ type: 'application/octet-stream', limit: '10mb' }),
    async (req, res) => {
      const query = uploadQuery.parse(req.query);
      // MU-13：普通候选上传仍允许 operator；带 rebuildOfVersionId 的“重建”属 admin 写操作。
      if (query.rebuildOfVersionId !== undefined) admin(req, res, () => {});
      if (!Buffer.isBuffer(req.body)) throw new AppError('CATALOG_FILE_INVALID', '请选择完整的目录文件', 422);
      const actor = actorFrom(res);
      const key = z.uuid().parse(req.get('Idempotency-Key'));
      if (await p24CatalogReady(db)) {
        const rule = query.ruleId ? null : await activeRule(db, query.ownerCode);
        if (query.ruleId || rule) {
          ok(
            res,
            await uploadP24Catalog(db, {
              ownerCode: query.ownerCode,
              fileName: query.fileName,
              bytes: req.body,
              importScope: query.importScope ?? 'full',
              key,
              actor,
              ...(query.ruleId ? { ruleId: query.ruleId } : {}),
            }),
          );
          return;
        }
      }
      if (!query.encoding) throw new AppError('CATALOG_FILE_INVALID', '请选择文件编码（UTF-8 或 GB18030）', 422);
      ok(
        res,
        await uploadLegacyCatalogWithTask(db, {
          ...query,
          encoding: query.encoding,
          bytes: req.body,
          key,
          actor,
        }),
      );
    },
  );
  router.get('/catalog/uploads/:id', web, async (req, res) =>
    ok(res, await uploadTaskResult(db, z.uuid().parse(req.params.id), actorFrom(res).username)),
  );
  router.get('/catalog/versions/:versionId/diff', web, async (req, res) => {
    ok(
      res,
      await queryVersionDiff(db, {
        ...catalogDiffQuerySchema.parse(req.query),
        versionId: versionId.parse(req.params.versionId),
      }),
    );
  });
  router.post('/catalog/versions/:versionId/publish', web, requireRole('admin'), async (req, res) =>
    ok(
      res,
      await publishCatalog(db, {
        ...catalogPublishInputSchema.parse(req.body),
        versionId: versionId.parse(req.params.versionId),
        key: z.uuid().parse(req.get('Idempotency-Key')),
        actor: actorFrom(res),
        enabled,
      }),
    ),
  );
}

function attachLegacyRoutes(router: express.Router, db: Database, web: express.RequestHandler): void {
  router.get('/catalog/legacy', web, async (_req, res) => ok(res, await legacyOverview(db)));
  router.get('/catalog/legacy/overview', web, async (_req, res) => ok(res, await legacyOverview(db)));
  router.get('/catalog/legacy/versions', web, async (req, res) => {
    const page = z.coerce.number().int().min(1).default(1).parse(req.query.page);
    ok(res, await legacyVersions(db, page));
  });
  router.get('/catalog/legacy/versions/:versionId/entries', web, async (req, res) => {
    const p = paging.parse(req.query);
    const id = versionId.parse(req.params.versionId);
    await readLegacyVersion(db, id);
    ok(res, await versionEntries(db, { versionId: id, after: p.afterBarcode, limit: p.limit }));
  });
  router.get('/catalog/legacy/versions/:versionId/source', web, async (req, res) => {
    const id = versionId.parse(req.params.versionId);
    await readLegacyVersion(db, id);
    const source = await readCatalogSource(db, id);
    res.set('Cache-Control', 'private, no-store');
    res.set('Content-Type', 'application/octet-stream');
    res.attachment(safeDownloadName(source.name));
    res.send(source.bytes);
  });
  router.get('/catalog/legacy/barcode-trace', web, async (req, res) => {
    await assertOwnerCatalogReady(db);
    const query = catalogBarcodeQuerySchema.parse(req.query);
    ok(res, await traceCatalogBarcode(db, query.barcode, { legacyOnly: true }));
  });
  router.post('/catalog/legacy/versions/:versionId/copy', web, requireRole('admin'), async (req, res) =>
    ok(
      res,
      await copyLegacyVersion(db, {
        sourceVersionId: versionId.parse(req.params.versionId),
        input: catalogCopyInputSchema.parse(req.body),
        key: z.uuid().parse(req.get('Idempotency-Key')),
        actor: actorFrom(res),
      }),
    ),
  );
}

function attachReaders(router: express.Router, db: Database): void {
  const read: express.RequestHandler = (_req, res, next) => {
    if (sessionSchema.parse(res.locals.session).channel === 'miniapp')
      throw new AppError('CLIENT_NOT_ALLOWED', '小程序不提供条码目录管理', 403);
    next();
  };
  router.get('/scan/catalog/manifest', read, async (req, res) =>
    ok(res, await manifest(db, catalogOwnerCodeSchema.optional().parse(req.query.ownerCode))),
  );
  router.get('/scan/catalog/legacy/manifest', read, async (_req, res) => ok(res, await manifest(db)));
  router.get('/scan/catalog/versions/:versionId/entries', read, async (req, res) => {
    const p = paging.parse(req.query);
    ok(
      res,
      await versionEntries(db, {
        versionId: versionId.parse(req.params.versionId),
        after: p.afterBarcode,
        limit: p.limit,
      }),
    );
  });
  router.get('/scan/plans/:id/fact-contexts', read, async (req, res) =>
    ok(
      res,
      await factContexts(
        db,
        idSchema.parse(req.params.id),
        z.string().max(36).default('').parse(req.query.afterFactId),
      ),
    ),
  );
}
