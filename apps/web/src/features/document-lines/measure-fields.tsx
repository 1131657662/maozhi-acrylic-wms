import { AutoComplete, Form, Segmented, Typography } from 'antd';
import { ProForm } from '@ant-design/pro-components';
import { useEffect, useRef } from 'react';
import { LINE_MEASURE_LIMITS, batchGradeSuggestions, type LineMeasureMode } from '@wms/contracts';
import { LineBatchSelect } from './batch-select';
import { PieceWeightsField } from './piece-weights-field';
import { lineMeasureCopy as copy } from './copy';
import './line-measure.css';
import { useOwnerCapabilityEffective } from '../master-data/owner-capability';
import { useMasterItem } from '../master-data/use-master-item';
import { gradeFieldEnabled, shouldClearGradeOnBatchChange } from './measure-policy';

type Name = (string | number)[];

interface Props {
  /** ProForm.Item 的字段路径前缀：Form.List 内用相对路径 `[]`，否则用绝对路径（如 `['lineExtras', index]`）。 */
  namePrefix: Name;
  /** Form.useWatch 的绝对路径前缀（useWatch 不继承 ProFormList 的行前缀）。 */
  watchPrefix: Name;
  ownerCode?: string | undefined;
  productCode?: string | undefined;
  /** 只有入库行录件重明细；出库计划行只选计量模式（实发件重归 P3-3b/P4）。 */
  withPieceWeights?: boolean;
  disabled?: boolean;
  /**
   * P13-WX D3：出库计划行批次/等级是独立限制——批次留空表示不限，等级可不选批次直接指定。
   * 入库行保持 false（等级依附批次：无批号=无等级，未选批次时等级禁用）。
   */
  allowGradeWithoutBatch?: boolean;
  /**
   * 是否按货主当前能力解析默认/允许/商品覆盖。
   * 新单为 true；已建单据（出库计划编辑）必须为 false：旧单按建单时绑定版本，
   * Web 不得用当前能力改写或禁用原模式；需要变更时由服务端按绑定版本校验。
   */
  applyCapability?: boolean;
}

/**
 * 单据行「批次 / 等级 / 计量模式（入库还含件重明细）」编辑区（P3-3a）。
 * 层级 = 商品/型号 → 批号 → 等级：入库行批次可选、等级依附批次（无批号=无等级，未选批次时等级禁用，
 * 切换/清空批次时清空等级）；出库计划行（allowGradeWithoutBatch）批次留空=不限，可仅指定等级，
 * 切换/清空批次不清空等级。等级候选只是建议，允许自由输入。
 */
export function LineMeasureFields({
  namePrefix,
  watchPrefix,
  ownerCode,
  productCode,
  withPieceWeights,
  disabled,
  allowGradeWithoutBatch,
  applyCapability = true,
}: Props) {
  const form = Form.useFormInstance();
  const explicitMode = Form.useWatch<LineMeasureMode | undefined>([...watchPrefix, 'measureMode'], form);
  const batchId = Form.useWatch<string | null | undefined>([...watchPrefix, 'batchId'], form);
  // P5-3：计量默认/允许/商品覆盖按该货主当前作业设置；未配置时回退旧偏好（API effective 已处理）。
  const product = useMasterItem('products', productCode);
  const effective = useOwnerCapabilityEffective(applyCapability ? ownerCode : undefined, product.data?.id);
  const measure = effective.data?.measure;
  const override = product.data?.id
    ? measure?.productOverrides.find((item) => item.productId === product.data?.id)
    : undefined;
  const allowed = override?.allowedModes?.length ? override.allowedModes : (measure?.allowedModes ?? [
    'package_tonne',
    'piece_weight',
  ]);
  // 默认值只在允许集合内回退；允许仅件重时选件重，绝不预选包吨。
  const configuredDefault = override?.defaultMode ?? measure?.defaultMode ?? null;
  const defaultMode = applyCapability
    ? configuredDefault && allowed.includes(configuredDefault)
      ? configuredDefault
      : allowed.length === 1
        ? allowed[0]
        : null
    : null;
  const mode = explicitMode ?? defaultMode ?? undefined;
  const measureOptions = [
    {
      label: copy.packageTonne,
      value: 'package_tonne' as LineMeasureMode,
      disabled: applyCapability && !allowed.includes('package_tonne'),
    },
    {
      label: copy.pieceWeight,
      value: 'piece_weight' as LineMeasureMode,
      disabled: applyCapability && !allowed.includes('piece_weight'),
    },
  ];
  const allowedKey = allowed.join(',');
  const autoMode = useRef<LineMeasureMode | null | undefined>(undefined);
  useEffect(() => {
    if (!applyCapability || !effective.data) return;
    const current = form.getFieldValue([...watchPrefix, 'measureMode']) as LineMeasureMode | null | undefined;
    // 未选或仍是上次自动带出的默认值时，跟随当前货主/商品能力重新解析；用户显式选择后不覆盖。
    if (current == null || current === autoMode.current) {
      form.setFieldValue([...watchPrefix, 'measureMode'], defaultMode ?? undefined);
      autoMode.current = defaultMode;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在能力默认值变化时联动
  }, [defaultMode, effective.data, applyCapability]);
  useEffect(() => {
    if (!applyCapability || !effective.data) return;
    const current = form.getFieldValue([...watchPrefix, 'measureMode']) as LineMeasureMode | undefined;
    if (current && !allowed.includes(current)) {
      const next = defaultMode ?? allowed[0];
      form.setFieldValue([...watchPrefix, 'measureMode'], next);
      autoMode.current = next;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在允许集合变化时重解析
  }, [allowedKey, effective.data, applyCapability]);
  const name = (key: string): Name => [...namePrefix, key];
  const previousBatch = useRef<string | null | undefined>(batchId);
  useEffect(() => {
    const previous = previousBatch.current;
    if (previous === batchId) return;
    previousBatch.current = batchId;
    if (!shouldClearGradeOnBatchChange(allowGradeWithoutBatch, previous, batchId)) return;
    form.setFieldValue([...watchPrefix, 'grade'], null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在批次变化时联动
  }, [batchId, allowGradeWithoutBatch]);
  const gradeEnabled = gradeFieldEnabled(allowGradeWithoutBatch, batchId);
  return (
    <div className="receipt-line-measure" role="group" aria-label={copy.section}>
      <ProForm.Item name={name('batchId')} label={copy.batch}>
        <LineBatchSelect
          ownerCode={ownerCode}
          productCode={productCode}
          disabled={disabled}
          placeholder={allowGradeWithoutBatch ? copy.batchAnyPlaceholder : undefined}
        />
      </ProForm.Item>
      <ProForm.Item
        name={name('grade')}
        label={copy.grade}
        rules={[{ max: LINE_MEASURE_LIMITS.gradeMaxLength, message: copy.gradeTooLong }]}
      >
        <AutoComplete
          options={batchGradeSuggestions.map((value) => ({ value }))}
          allowClear
          placeholder={
            gradeEnabled
              ? allowGradeWithoutBatch
                ? copy.gradeAnyPlaceholder
                : copy.gradePlaceholder
              : copy.gradeNeedsBatch
          }
          disabled={disabled || !gradeEnabled}
        />
      </ProForm.Item>
      <ProForm.Item
        name={name('measureMode')}
        label={copy.measureMode}
        getValueProps={(value: LineMeasureMode | null | undefined) => ({
          value: applyCapability ? (value ?? defaultMode ?? undefined) : value,
        })}
        extra={
          !applyCapability
            ? copy.boundVersionHint
            : allowed.length === 1
            ? `该货主当前只允许${allowed[0] === 'piece_weight' ? copy.pieceWeight : copy.packageTonne}`
            : undefined
        }
      >
        <Segmented options={measureOptions} disabled={disabled} />
      </ProForm.Item>
      {withPieceWeights && mode === 'piece_weight' && (
        <ProForm.Item
          name={name('pieceWeightsGrams')}
          label={copy.pieceWeights}
          rules={[
            {
              validator: async (_, value: number[] | undefined) => {
                if (!value?.length) throw new Error(copy.pieceWeightsRequired);
              },
            },
          ]}
        >
          <PieceWeightsField disabled={disabled} />
        </ProForm.Item>
      )}
      {withPieceWeights && mode === 'piece_weight' && (
        <Typography.Text type="secondary" className="receipt-line-measure-hint">
          {copy.measureHint}
        </Typography.Text>
      )}
    </div>
  );
}
