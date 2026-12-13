import {
  publicStocktakePreviewSchema,
  publicStocktakeDetailSchema,
  stocktakeQuerySchema,
  stocktakeCopy,
  type StocktakeQuery,
  type StocktakeLine,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { getStocktake, listStocktakes, stocktakeLines } from './read-model.ts';
import { stocktakePreview } from './preview.ts';
import { isBlindHidden, publicHeader, publicLine } from './visibility.ts';
import { discoveryPage } from './discovery-read.ts';

export async function publicStocktakeList(db: Database, query: StocktakeQuery) {
  const result = await listStocktakes(db, query);
  return { ...result, items: result.items.map(publicHeader) };
}
export async function publicStocktakeDetail(db: Database, id: string, query = stocktakeQuerySchema.parse({})) {
  const take = publicHeader(await getStocktake(db, id));
  return publicStocktakeDetailSchema.parse({ ...take, discoveries: await discoveryPage(db, id, query) });
}
export async function publicStocktakeLines(db: Database, id: string, query: StocktakeQuery) {
  const take = await getStocktake(db, id);
  // P17-8：盲盘未揭示不得按差异筛选，也不返回差异统计。
  if (query.filter === 'changed' && isBlindHidden(take))
    throw new AppError('STOCKTAKE_BLIND_FILTER_UNSUPPORTED', stocktakeCopy.blindFilterUnsupported, 409);
  const result = await stocktakeLines(db, id, query);
  return { ...result, items: result.items.map((line) => publicLine(take, line)) };
}
export async function publicReadingResult(db: Database, id: string, line: StocktakeLine) {
  return publicLine(await getStocktake(db, id), line);
}
export async function publicStocktakePreview(db: Database, id: string) {
  const preview = await stocktakePreview(db, id);
  return publicStocktakePreviewSchema.parse({ ...preview, stocktake: publicHeader(preview.stocktake) });
}
