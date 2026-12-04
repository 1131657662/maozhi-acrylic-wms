import { shanghaiToday, validateCustomFieldValues, type CustomFieldValueDefinition, type MasterImportKind } from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { clip, isCalendarDate } from './cells.ts';
import type { Evaluation, EvaluatedRow, ImportPayload, ParsedImportRow } from './types.ts';

interface OwnerCandidate {
  code: string;
  active: boolean;
}
interface CategoryCandidate {
  code: string;
  active: boolean;
}

const TEXT_LIMITS: Array<[keyof Record<string, string>, number, string]> = [
  ['外部编码', 80, '外部编码'],
  ['包装类型', 100, '包装类型'],
  ['包装颜色', 100, '包装颜色'],
  ['扎带颜色', 100, '扎带颜色'],
  ['单位', 16, '单位'],
  ['产地', 200, '产地'],
  ['备注', 500, '备注'],
];

function key(ownerCode: string, ...parts: string[]): string {
  return [ownerCode, ...parts].join('\u0000');
}

function emptyPayload(ownerCode: string, ownerName: string, name: string, model: string): ImportPayload {
  return { ownerCode, ownerName, name, model, customFields: {} };
}

/** 逐行校验（P2-6 预览）：只读取库，不创建商品/批次；文件内重复按行号顺序模拟落库结果。 */
export async function evaluateRows(
  db: Database,
  kind: MasterImportKind,
  rows: ParsedImportRow[],
  active: CustomFieldValueDefinition[],
  productRequired: CustomFieldValueDefinition[],
): Promise<Evaluation> {
  const ownersByName = new Map<string, OwnerCandidate[]>();
  for (const row of await db.all('SELECT code,name,active FROM master_owners')) {
    const name = String(row.name).trim();
    ownersByName.set(name, [
      ...(ownersByName.get(name) ?? []),
      { code: String(row.code), active: Number(row.active) === 1 },
    ]);
  }
  const categoriesByName = new Map<string, CategoryCandidate>();
  for (const row of await db.all('SELECT code,name,active FROM master_product_categories')) {
    categoriesByName.set(String(row.name).trim(), { code: String(row.code), active: Number(row.active) === 1 });
  }

  const out: EvaluatedRow[] = [];
  const plannedSku = new Map<string, number>();
  const plannedExternal = new Map<string, number>();
  const plannedProducts = new Map<string, 'create'>();
  const plannedBatches = new Map<string, number>();
  let productsToCreate = 0;
  let productsToReuse = 0;
  let batchesToCreate = 0;

  for (const parsed of rows) {
    const cells = parsed.cells;
    const ownerName = cells['货主'] ?? '';
    const name = cells['品名'] ?? '';
    const model = cells['规格'] ?? '';
    const payload = emptyPayload('', ownerName, name, model);
    const fail = (message: string) => {
      out.push({ rowNo: parsed.rowNo, action: 'error', message: clip(message), payload });
    };
    if (!ownerName) {
      fail('货主为空');
      continue;
    }
    const candidates = ownersByName.get(ownerName) ?? [];
    if (!candidates.length) {
      fail('货主不存在');
      continue;
    }
    if (candidates.length > 1) {
      fail('货主名称不唯一，请先在货主页签确认');
      continue;
    }
    const owner = candidates[0]!;
    if (!owner.active) {
      fail('货主已停用');
      continue;
    }
    payload.ownerCode = owner.code;
    if (!name) {
      fail('品名为空');
      continue;
    }
    if (name.length > 200) {
      fail('品名最多 200 个字符');
      continue;
    }
    if (!model) {
      fail('规格为空');
      continue;
    }
    if (model.length > 200) {
      fail('规格最多 200 个字符');
      continue;
    }
    const over = TEXT_LIMITS.find(([header, max]) => (cells[header] ?? '').length > max);
    if (over) {
      fail(`${over[2]}最多 ${over[1]} 个字符`);
      continue;
    }
    const skuKey = key(owner.code, name, model);
    const custom = validateCustomFieldValues(active, parsed.customFields, null);
    if (custom.issues.length) {
      fail(custom.issues.map((issue) => issue.message).join('；'));
      continue;
    }
    payload.customFields = custom.value;
    payload.originPlace = cells['产地'] || null;
    payload.memo = cells['备注'] || null;
    if (kind === 'products') {
      const duplicateRow = plannedSku.get(skuKey);
      if (duplicateRow) {
        fail(`与第 ${duplicateRow} 行重复：同货主同品名同规格`);
        continue;
      }
      if (await productBySku(db, owner.code, name, model)) {
        fail('该货主下已存在相同品名与规格的商品');
        continue;
      }
      const externalCode = cells['外部编码'] || null;
      if (externalCode) {
        const externalRow = plannedExternal.get(key(owner.code, externalCode));
        if (externalRow) {
          fail(`与第 ${externalRow} 行重复：外部编码「${externalCode}」`);
          continue;
        }
        const taken = await db.get(
          `SELECT name FROM master_products WHERE owner_code=? AND external_code=? AND source_del_flag=0 LIMIT 1`,
          [owner.code, externalCode],
        );
        if (taken) {
          fail(`外部编码已被「${String(taken.name)}」占用`);
          continue;
        }
      }
      const categoryName = cells['商品分类'] ?? '';
      if (categoryName) {
        const category = categoriesByName.get(categoryName);
        if (!category || !category.active) {
          fail('分类不存在或已停用');
          continue;
        }
        payload.categoryCode = category.code;
      }
      payload.externalCode = externalCode;
      payload.packageType = cells['包装类型'] || null;
      payload.packageColor = cells['包装颜色'] || null;
      payload.strapColor = cells['扎带颜色'] || null;
      payload.unit = cells['单位'] || null;
      if (externalCode) plannedExternal.set(key(owner.code, externalCode), parsed.rowNo);
      plannedSku.set(skuKey, parsed.rowNo);
      productsToCreate += 1;
      out.push({ rowNo: parsed.rowNo, action: 'create', payload });
      continue;
    }
    const product = await productBySku(db, owner.code, name, model);
    if (product && Number(product.active) !== 1) {
      fail('商品已停用，不能新建批次');
      continue;
    }
    let productAction: 'create' | 'reuse';
    if (product) {
      productAction = 'reuse';
    } else if (plannedProducts.has(skuKey)) {
      productAction = 'reuse';
    } else {
      if (productRequired.length) {
        fail(
          `商品不存在，请先在商品页签建档或导入商品（商品自定义字段「${productRequired
            .map((definition) => definition.label)
            .join('、')}」为必填）`,
        );
        continue;
      }
      productAction = 'create';
    }
    const batchNo = cells['批号'] ?? '';
    if (!batchNo) {
      fail('批号为空');
      continue;
    }
    if (batchNo.length > 64) {
      fail('批号最多 64 个字符');
      continue;
    }
    const batchKey = key(owner.code, skuKey, batchNo);
    const duplicateBatch = plannedBatches.get(batchKey);
    if (duplicateBatch) {
      fail(`与第 ${duplicateBatch} 行重复：同货主同商品批号「${batchNo}」`);
      continue;
    }
    if (product) {
      const taken = await db.get(
        'SELECT id FROM product_batches WHERE owner_code=? AND product_id=? AND batch_no=? LIMIT 1',
        [owner.code, String(product.id), batchNo],
      );
      if (taken) {
        fail('该货主该商品下已存在相同批号');
        continue;
      }
    }
    const productionDate = cells['生产日期'] || null;
    if (productionDate && !isCalendarDate(productionDate)) {
      fail('生产日期格式不正确（YYYY-MM-DD）');
      continue;
    }
    payload.batchNo = batchNo;
    payload.productionDate = productionDate;
    // 全部校验通过后再登记文件内唯一与商品计数：错误行不得占用行号或计数。
    if (!product && productAction === 'create') {
      plannedProducts.set(skuKey, 'create');
      productsToCreate += 1;
    } else if (product && !plannedProducts.has(skuKey)) productsToReuse += 1;
    plannedBatches.set(batchKey, parsed.rowNo);
    batchesToCreate += 1;
    out.push({
      rowNo: parsed.rowNo,
      action: 'create',
      productAction,
      warning: productionDate && productionDate > shanghaiToday() ? '生产日期晚于今天，已按原值导入' : undefined,
      payload,
    });
  }
  return { rows: out, productsToCreate, productsToReuse, batchesToCreate };
}

async function productBySku(db: Database, ownerCode: string, name: string, model: string) {
  return db.get(
    `SELECT id,active FROM master_products
    WHERE owner_code=? AND name=? AND COALESCE(model,'')=COALESCE(?,'') AND source_del_flag=0 LIMIT 1`,
    [ownerCode, name, model],
  );
}
