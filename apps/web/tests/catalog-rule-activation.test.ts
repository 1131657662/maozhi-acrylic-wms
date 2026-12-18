import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  keyImpactSourceFieldsText,
  keyMigrationConflictReasonLabel,
  ruleActivationOutcome,
  type CatalogRuleActivateResult,
} from '../src/features/catalog/rule-activation-model';

const source = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

function outcomeFixture(overrides: {
  changed?: boolean;
  executed?: boolean;
  confirmRequested?: boolean;
  staleCandidates?: number;
  confirmedEquivalent?: boolean;
  migratedGroups?: number;
  migratedBarcodes?: number;
  skippedGroups?: number;
  skippedBarcodes?: number;
  conflictGroups?: number;
  conflictBarcodes?: number;
}): CatalogRuleActivateResult {
  const changed = overrides.changed ?? true;
  const executed = overrides.executed ?? false;
  return {
    rule: {} as CatalogRuleActivateResult['rule'],
    headRevision: 2,
    supersededRuleId: null,
    mappingImpact: {
      sourceKeyDefinitionChanged: changed,
      equivalentToPrevious: false,
      confirmedEquivalent: overrides.confirmedEquivalent ?? false,
      staleCandidates: overrides.staleCandidates ?? 0,
      keyMigration: {
        confirmRequested: overrides.confirmRequested ?? executed,
        executed: changed && executed,
        safeGroups: 4,
        safeBarcodes: 12,
        migratedGroups: overrides.migratedGroups ?? (executed ? 4 : 0),
        migratedBarcodes: overrides.migratedBarcodes ?? (executed ? 12 : 0),
        skippedGroups: overrides.skippedGroups ?? (executed ? 0 : 4),
        skippedBarcodes: overrides.skippedBarcodes ?? (executed ? 0 : 12),
        conflictGroups: overrides.conflictGroups ?? 0,
        conflictBarcodes: overrides.conflictBarcodes ?? 0,
        unmappedGroups: 1,
        unmappedBarcodes: 2,
        unmappableGroups: 0,
        unmappableBarcodes: 0,
      },
    },
  } as CatalogRuleActivateResult;
}

test('F-05 冲突原因与来源信息展示为业务中文，不展示内部键/UUID', () => {
  assert.equal(keyMigrationConflictReasonLabel('product_conflict'), '同一新组内旧映射指向不同商品');
  assert.equal(keyMigrationConflictReasonLabel('mixed_mapping'), '同一新组内混合已映射与未映射');
  assert.equal(keyMigrationConflictReasonLabel('invalid_target'), '旧映射目标已失效或不属于当前货主');
  assert.equal(keyMigrationConflictReasonLabel('existing_memory_conflict'), '新键在全局映射记忆中已有不同目标');
  assert.equal(keyMigrationConflictReasonLabel('other'), '冲突原因待核实');
  assert.equal(
    keyImpactSourceFieldsText({ productName: '中新', description: '描述 A' }, { productName: '品名', description: '描述' }),
    '品名：中新 · 描述：描述 A',
  );
  assert.equal(keyImpactSourceFieldsText({}, {}), '来源信息缺失');
});

test('F-05 启用结果：确认迁移/未确认跳过/等价保留分别提示，冲突与旧候选过期不混淆', () => {
  const migrated = ruleActivationOutcome(
    outcomeFixture({ executed: true, conflictGroups: 2, conflictBarcodes: 5, staleCandidates: 3 }),
    '规则 v2',
  );
  assert.equal(migrated.title, '规则 v2 已启用（已确认迁移旧映射）');
  assert.equal(migrated.warning, true);
  assert.ok(migrated.lines.some((line) => line.includes('已迁移无冲突旧映射：4 组 / 12 条码')));
  assert.ok(migrated.lines.some((line) => line.includes('冲突组 2 组 / 5 条码未自动迁移')));
  assert.ok(migrated.lines.some((line) => line.includes('新组无旧映射 1 组 / 2 条码')));
  assert.ok(migrated.lines.some((line) => line.includes('旧候选 3 个已标记为过期')));
  const skipped = ruleActivationOutcome(outcomeFixture({ executed: false, conflictGroups: 1, conflictBarcodes: 2 }), '规则 v2');
  assert.equal(skipped.title, '规则 v2 已启用（未确认迁移，已跳过旧映射）');
  assert.ok(skipped.lines.some((line) => line.includes('未确认迁移：跳过可迁移旧映射 4 组 / 12 条码')));
  assert.ok(skipped.lines.some((line) => line.includes('冲突 1 组 / 2 条码')));
  const unchanged = ruleActivationOutcome(
    outcomeFixture({ changed: false, confirmedEquivalent: true }),
    '规则 v2',
  );
  assert.equal(unchanged.title, '规则 v2 已启用');
  assert.equal(unchanged.warning, false);
  assert.ok(unchanged.lines.some((line) => line.includes('未执行映射迁移')));
  assert.ok(unchanged.lines.some((line) => line.includes('已确认规则等价')));
});

test('F-05 规则启用前必须只读预演，确认勾选后才发送 confirmKeyMigration=true', () => {
  const api = source('../src/features/catalog/p24-api.ts');
  assert.equal(api.includes("`/catalog/import-rules/${ruleId}/key-impact?${ownerQuery(ownerCode)}`"), true);
  assert.equal(api.includes('catalogRuleKeyImpactSchema'), true);
  const component = source('../src/features/catalog/import-section.tsx');
  assert.equal(component.includes('fetchRuleKeyImpact'), true);
  assert.equal(component.includes('catalog-rule-key-impact'), true);
  assert.equal(component.includes('catalog-key-impact-counts'), true);
  assert.equal(component.includes('catalog-key-impact-conflicts'), true);
  assert.equal(component.includes('catalog-key-migration-notice'), true);
  assert.equal(component.includes('catalog-confirm-key-migration'), true);
  assert.equal(component.includes('catalog-rule-activation-result'), true);
  assert.equal(component.includes('catalog-rule-activate-dialog'), true);
  assert.equal(component.includes('confirmKeyMigration: requiresMigration && confirmKeyMigration'), true);
  assert.equal(component.includes('confirmEquivalent: showEquivalent ? equivalent : false'), true);
  assert.equal(component.includes('const [confirmKeyMigration, setConfirmKeyMigration] = useState(false);'), true);
  assert.equal(component.includes('disabled: !preview || impact.isFetching'), true);
  assert.equal(component.includes('preview.requiresKeyMigrationConfirmation'), true);
  assert.equal(component.includes('copy.keyImpactSplits'), true);
  assert.equal(component.includes('copy.keyImpactMerges'), true);
  assert.equal(component.includes('copy.keyImpactSafe'), true);
  assert.equal(component.includes('copy.keyImpactConflict'), true);
  assert.equal(component.includes('copy.keyImpactUnmapped'), true);
  assert.equal(component.includes('copy.keyImpactUnmappable'), true);
  assert.equal(component.includes('copy.keyImpactNoHead'), true);
  assert.equal(component.includes('copy.keyImpactConflictTruncated'), true);
  assert.equal(component.includes('closeActivate'), true);
  assert.equal(component.includes("confirmKeyMigration: false"), false);
  // 权限：启用列仅在 admin 分支渲染；预演查询仅在 admin 打开启用弹窗时读取。
  assert.equal(component.includes('...(admin'), true);
  assert.equal(component.includes('enabled: Boolean(activating && admin)'), true);
  // 不展示内部键/UUID：冲突样例不读取 newKey/productIds；previousRuleId 仅用于是否展示等价确认，不渲染。
  assert.equal(component.includes('row.newKey'), false);
  assert.equal(component.includes('productIds'), false);
  assert.equal(component.includes('preview.previousRuleId}'), false);
  assert.equal(component.includes('preview.ruleId'), false);
  assert.equal(component.includes('preview.ownerCode'), false);
});
