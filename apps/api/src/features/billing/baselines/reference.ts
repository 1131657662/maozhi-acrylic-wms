import type { Database } from '../../../db/mysql.ts';
import { addD, decOf, formatD, parseDec, subD, zeroD } from '../decimal.ts';

interface RefItem {
  productCode: string;
  productName: string;
  model: string | null;
  packages: number;
  weightTonnes: string;
}
export interface SystemReference {
  available: boolean;
  reasonUnavailable?: string;
  items: RefItem[];
}
/**
 * 系统账面参考（只读）：从当前两层库存读模型出发，倒扣生效日及之后的库存流水，得到生效日日初参考。
 * 仅作核对，不写入库存、不自动确认基线；历史遗留不可解析行或倒算为负时返回不可得。
 */
export async function systemReferenceAt(
  db: Database,
  ownerCode: string,
  warehouseCode: string,
  effectiveFrom: string,
): Promise<SystemReference> {
  const legacy = await db.get(
    'SELECT 1 AS hit FROM stock_legacy WHERE owner_code=? AND warehouse_code=? AND (packages<>0 OR weight_tonnes<>0) LIMIT 1',
    [ownerCode, warehouseCode],
  );
  if (legacy) return { available: false, reasonUnavailable: '该仓存在历史遗留库存行，系统账面期初参考不可得，请人工核对并填写差异说明', items: [] };
  const productMap = new Map<string, { productName: string; model: string | null }>();
  const balance = new Map<string, { packages: number; tonnes: ReturnType<typeof zeroD> }>();
  const ensure = (code: string, name: string, model: string | null) => {
    if (!productMap.has(code)) productMap.set(code, { productName: name, model });
    if (!balance.has(code)) balance.set(code, { packages: 0, tonnes: zeroD() });
    return balance.get(code)!;
  };
  const aggregate = await db.all(
    `SELECT s.product_code AS code,p.name,p.model,s.packages,s.weight_tonnes AS tonnes
     FROM stock_aggregate s JOIN master_products p ON p.code=s.product_code
     WHERE s.warehouse_code=? AND s.owner_code=? AND s.source_del_flag=0 AND p.owner_code=?`,
    [warehouseCode, ownerCode, ownerCode],
  );
  for (const row of aggregate) {
    const entry = ensure(String(row.code), String(row.name), row.model == null ? null : String(row.model));
    entry.packages += Number(row.packages);
    entry.tonnes = addD(entry.tonnes, decOf(String(row.tonnes)));
  }
  const buckets = await db.all(
    `SELECT p.code,p.name,p.model,SUM(b.pieces) AS pieces,SUM(b.pieces*b.piece_weight_grams) AS grams
     FROM stock_buckets b JOIN master_products p ON p.id=b.product_id
     WHERE b.warehouse_code=? AND b.owner_code=? AND b.is_shadow=0 AND p.owner_code=? GROUP BY p.code,p.name,p.model`,
    [warehouseCode, ownerCode, ownerCode],
  );
  for (const row of buckets) {
    const entry = ensure(String(row.code), String(row.name), row.model == null ? null : String(row.model));
    entry.packages += Number(row.pieces);
    entry.tonnes = addD(entry.tonnes, { n: BigInt(String(row.grams ?? '0')), s: 6 });
  }
  const layered = await db.get("SHOW COLUMNS FROM stock_journal LIKE 'inventory_layer'");
  const layerExpr = layered ? "inventory_layer" : "'aggregate'";
  const moves = await db.all(
    `SELECT j.product_code AS code,MAX(p.name) AS name,MAX(p.model) AS model,
       SUM(CASE WHEN ${layerExpr}='aggregate' THEN j.packages_delta ELSE 0 END) AS aggPackages,
       SUM(CASE WHEN ${layerExpr}='aggregate' THEN j.tonnes_delta ELSE 0 END) AS aggTonnes,
       SUM(CASE WHEN ${layerExpr}='bucket' THEN j.pieces_delta ELSE 0 END) AS bucketPieces,
       SUM(CASE WHEN ${layerExpr}='bucket' THEN j.pieces_delta*j.piece_weight_grams ELSE 0 END) AS bucketGrams
     FROM stock_journal j LEFT JOIN master_products p ON p.code=j.product_code
     WHERE j.warehouse_code=? AND j.owner_code=? AND j.source_del_flag=0 AND j.effective_date>=?
     GROUP BY j.product_code`,
    [warehouseCode, ownerCode, effectiveFrom],
  );
  for (const row of moves) {
    const entry = ensure(String(row.code), String(row.name ?? row.code), row.model == null ? null : String(row.model));
    entry.packages -= Number(row.aggPackages ?? 0) + Number(row.bucketPieces ?? 0);
    entry.tonnes = subD(entry.tonnes, decOf(String(row.aggTonnes ?? '0')));
    entry.tonnes = subD(entry.tonnes, { n: BigInt(String(row.bucketGrams ?? '0')), s: 6 });
  }
  const items: RefItem[] = [];
  let negative = false;
  for (const [code, entry] of [...balance.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (entry.packages < 0 || entry.tonnes.n < 0n) negative = true;
    const info = productMap.get(code)!;
    items.push({
      productCode: code,
      productName: info.productName,
      model: info.model,
      packages: entry.packages,
      weightTonnes: formatD(entry.tonnes, 4),
    });
  }
  if (negative) return { available: false, reasonUnavailable: '系统账面倒算出现负库存，期初参考不可得，请人工核对并填写差异说明', items: [] };
  return { available: true, items: items.filter((item) => item.packages !== 0 || Number(item.weightTonnes) !== 0) };
}

export async function draftReferenceItems(db: Database, ownerCode: string, warehouseCode: string) {
  return systemReferenceAt(db, ownerCode, warehouseCode, '9999-12-31');
}
export function compareReference(
  lines: Array<{ productCode: string; productName?: string; model?: string | null; packages: number; weightTonnes: string }>,
  reference: SystemReference,
) {
  const refMap = new Map(reference.items.map((item) => [item.productCode, item]));
  const lineMap = new Map(lines.map((line) => [line.productCode, line]));
  const codes = [...new Set([...lineMap.keys(), ...refMap.keys()])].sort();
  const items = codes.map((code) => {
    const line = lineMap.get(code), ref = refMap.get(code);
    const basePackages = line?.packages ?? 0, baseTonnes = line?.weightTonnes ?? '0.0000';
    const refPackages = ref ? ref.packages : reference.available ? 0 : null;
    const refTonnes = ref ? ref.weightTonnes : reference.available ? '0.0000' : null;
    const packageDiff = refPackages == null ? null : basePackages - refPackages;
    const weightDiffTonnes = refTonnes == null ? null : formatD(subD(parseDec(baseTonnes), parseDec(refTonnes)), 4);
    return {
      productCode: code,
      productName: line?.productName ?? ref?.productName ?? code,
      model: line?.model ?? ref?.model ?? null,
      baselinePackages: basePackages,
      referencePackages: refPackages,
      baselineWeightTonnes: baseTonnes,
      referenceWeightTonnes: refTonnes,
      packageDiff,
      weightDiffTonnes,
    };
  });
  const hasDifference = !reference.available ||
    items.some((item) => (item.packageDiff ?? 0) !== 0 || Number(item.weightDiffTonnes ?? '0') !== 0);
  return {
    available: reference.available,
    hasDifference,
    ...(reference.reasonUnavailable ? { reasonUnavailable: reference.reasonUnavailable } : {}),
    items,
  };
}
