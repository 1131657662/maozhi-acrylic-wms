import { AutoComplete, Form, Segmented, Typography } from 'antd';
import { ProForm } from '@ant-design/pro-components';
import { useEffect, useRef } from 'react';
import { LINE_MEASURE_LIMITS, batchGradeSuggestions, type LineMeasureMode } from '@wms/contracts';
import { LineBatchSelect } from './batch-select';
import { PieceWeightsField } from './piece-weights-field';
import { lineMeasureCopy as copy } from './copy';
import './line-measure.css';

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
}

const measureOptions = [
  { label: copy.packageTonne, value: 'package_tonne' },
  { label: copy.pieceWeight, value: 'piece_weight' },
];

/**
 * 单据行「批次 / 等级 / 计量模式（入库还含件重明细）」编辑区（P3-3a）。
 * 层级 = 商品/型号 → 批号 → 等级：批次可选，等级依附批次（无批号=无等级）；
 * 未选批次时等级禁用，切换/清空批次时清空等级；等级候选只是建议，允许自由输入。
 */
export function LineMeasureFields({ namePrefix, watchPrefix, ownerCode, productCode, withPieceWeights, disabled }: Props) {
  const form = Form.useFormInstance();
  const mode = Form.useWatch<LineMeasureMode | undefined>([...watchPrefix, 'measureMode'], form) ?? 'package_tonne';
  const batchId = Form.useWatch<string | null | undefined>([...watchPrefix, 'batchId'], form);
  const name = (key: string): Name => [...namePrefix, key];
  const previousBatch = useRef<string | null | undefined>(batchId);
  useEffect(() => {
    const previous = previousBatch.current;
    if (previous === batchId) return;
    previousBatch.current = batchId;
    // 首次从「无批次」到「有批次」是 hydrate（模板复制/编辑回填或用户首次选批）：
    // 用户首次选批时等级尚不可编辑，无需清空；模板/编辑回填必须保留原等级，不能当作用户切换。
    // 之后真正的切换/清空批次才把等级显式置 null（区分「未提交 undefined=保持原值」与「已清空 null」）。
    if (previous === undefined && batchId != null) return;
    form.setFieldValue([...watchPrefix, 'grade'], null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在批次变化时联动
  }, [batchId]);
  const gradeEnabled = Boolean(batchId);
  return (
    <div className="receipt-line-measure" role="group" aria-label={copy.section}>
      <ProForm.Item name={name('batchId')} label={copy.batch}>
        <LineBatchSelect ownerCode={ownerCode} productCode={productCode} disabled={disabled} />
      </ProForm.Item>
      <ProForm.Item
        name={name('grade')}
        label={copy.grade}
        rules={[{ max: LINE_MEASURE_LIMITS.gradeMaxLength, message: copy.gradeTooLong }]}
      >
        <AutoComplete
          options={batchGradeSuggestions.map((value) => ({ value }))}
          allowClear
          placeholder={gradeEnabled ? copy.gradePlaceholder : copy.gradeNeedsBatch}
          disabled={disabled || !gradeEnabled}
        />
      </ProForm.Item>
      <ProForm.Item name={name('measureMode')} label={copy.measureMode} initialValue="package_tonne">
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
