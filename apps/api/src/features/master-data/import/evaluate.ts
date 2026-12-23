import { shanghaiToday, validateCustomFieldValues, type CustomFieldValueDefinition, type MasterImportKind } from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { masterConfigReady } from '../../../db/schema-support.ts';
import { masterOptionProductColumns, masterOptionTypeLabels, type MasterOptionType } from '@wms/contracts';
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
  // 展示值按契约上限截断：超长单元格只让本行报错，不能让整份预览的响应校验失败（F1）。
  return { ownerCode, ownerName: clip(ownerName, 200), name: clip(name, 200), model: clip(model, 200), customFields: {} };
}

/** 逐行校验（P2-6 预览）：只读取库，不创建商品/批次；文件内重复按行号顺序模拟落库结果。 */
export async function evaluateRows(
  db: Database,
  kind: MasterImportKind,
  rows: ParsedImportRow[],
  active: CustomFieldValueDefinition[],
  productRequired: CustomFieldValueDefinition[],
): Promise<Evaluation> {
  // P11-9：商品导入的新包装/单位值同样要落在启用字典里（旧库未应用 058 时保持自由文本）。
  const optionNames = kind === 'products' ? await activeOptionNames(db) : null;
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
    if (ownerName.length > 200) {
      fail('货主名称最多 200 个字符');
      continue;
    }
    const candidates = ownersByName.get(ownerName) ?? [];
    if (!candidates.length) {
      fail('找不到该货主，请核对表格中的货主名称是否与货主档案一致。');
      continue;
    }
    if (candidates.length > 1) {
      fail('有多个同名货主，请先到货主档案核对，再重新上传。');
      continue;
    }
    const owner = candidates[0]!;
    if (!owner.active) {
      fail('该货主已停用，请核对货主名称。如需继续使用，请联系管理员。');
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
      const skuTaken = await productSkuTaken(db, owner.code, name, model);
      if (skuTaken) {
        fail(
          Number(skuTaken.source_del_flag) === 1
            ? '这位货主已有相同品名和规格的历史档案，可能已删除。请先核对原档案，再决定是否更正表格或联系管理员。'
            : '该货主下已存在相同品名与规格的商品',
        );
        continue;
      }
      const externalCode = cells['外部编码'] || null;
      if (externalCode) {
        const externalRow = plannedExternal.get(key(owner.code, externalCode));
        if (externalRow) {
          fail(`与第 ${externalRow} 行重复：外部编码「${externalCode}」`);
          continue;
        }
        const taken = await externalCodeTaken(db, owner.code, externalCode);
        if (taken) {
          fail(
            `外部编码已被「${String(taken.name)}」${Number(taken.source_del_flag) === 1 ? '的历史档案（含已删除）' : ''}占用，请更换编码或联系管理员处理`,
          );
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
      if (optionNames) {
        const invalid = productOptionIssue(optionNames, {
          unit: payload.unit,
          package_type: payload.packageType,
          package_color: payload.packageColor,
          strap_color: payload.strapColor,
        });
        if (invalid) {
          fail(invalid);
          continue;
        }
      }
      if (externalCode) plannedExternal.set(key(owner.code, externalCode), parsed.rowNo);
      plannedSku.set(skuKey, parsed.rowNo);
      productsToCreate += 1;
      out.push({ rowNo: parsed.rowNo, action: 'create', payload });
      continue;
    }
    const product = await liveProductBySku(db, owner.code, name, model);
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
      const historical = await productSkuTaken(db, owner.code, name, model);
      if (historical) {
        fail('商品不存在，但该货主下有同品名同规格的历史档案（含已删除），请先在商品页签处理或调整品名/规格');
        continue;
      }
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
        fail('这位货主的该商品已有相同批号，请核对批号，避免重复建档。');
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

async function activeOptionNames(db: Database): Promise<Map<MasterOptionType, Set<string>> | null> {
  if (!(await masterConfigReady(db))) return null;
  const names = new Map<MasterOptionType, Set<string>>();
  for (const type of Object.keys(masterOptionProductColumns) as MasterOptionType[])
    names.set(
      type,
      new Set(
        (await db.all('SELECT name FROM master_options WHERE type=? AND active=1', [type])).map((row) =>
          String(row.name),
        ),
      ),
    );
  return names;
}

function productOptionIssue(
  names: Map<MasterOptionType, Set<string>>,
  values: Record<MasterOptionType, string | null>,
): string | null {
  for (const [type, allowed] of names) {
    const value = values[type];
    if (value && !allowed.has(value))
      return `${masterOptionTypeLabels[type]}「${value}」不在启用字典中，请先在业务配置中维护`;
  }
  return null;
}

async function liveProductBySku(db: Database, ownerCode: string, name: string, model: string) {
  return db.get(
    `SELECT id,active FROM master_products
    WHERE owner_code=? AND name=? AND COALESCE(model,'')=COALESCE(?,'') AND source_del_flag=0 LIMIT 1`,
    [ownerCode, name, model],
  );
}

/** 与 034 唯一键 / assertProductIdentityFree 同口径：含软删/历史行，避免预览 ready→确认 409 死循环（F2）。 */
async function productSkuTaken(db: Database, ownerCode: string, name: string, model: string) {
  return db.get(
    `SELECT id,source_del_flag FROM master_products
    WHERE owner_code=? AND name=? AND COALESCE(model,'')=COALESCE(?,'') LIMIT 1`,
    [ownerCode, name, model],
  );
}

async function externalCodeTaken(db: Database, ownerCode: string, externalCode: string) {
  return db.get(
    'SELECT name,source_del_flag FROM master_products WHERE owner_code=? AND external_code=? LIMIT 1',
    [ownerCode, externalCode],
  );
}
