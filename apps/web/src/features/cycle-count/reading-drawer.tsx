import { useState } from 'react';
import { Alert, Button, Drawer, Form, Space } from 'antd';
import { ProForm, ProFormDigit } from '@ant-design/pro-components';
import { gramsToTonnes, tonnesDeltaToGrams } from '../../lib/weight-input';
import { cycleCountLineSchema, tonnes, type CycleCountLine } from '@wms/contracts';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { useFormErrors } from '../../components/use-form-errors';
import { RequestError } from '../../components/RequestError';
import { request } from '../../api/client';
import { cycleLineKeyPath, useSaveCycleReading } from './keys';
import { cyclePageCopy as copy } from './copy';
import {
  estimatedWeightGrams,
  submitWeightSource,
  type WeightMode,
} from '../stocktake/weight-estimate';

interface Values {
  packages: number;
  tonnes: number;
}

export function CycleReadingDrawer({
  id,
  line,
  onClose,
  onSaved,
}: {
  id: string;
  line: CycleCountLine;
  onClose: () => void;
  onSaved?: (advance: boolean) => void;
}) {
  const [current, setCurrent] = useState(line);
  const [refreshError, setRefreshError] = useState<unknown>(null);
  const [form] = Form.useForm<Values>();
  const draft = useFormDraft(form, 'cycle-count-reading', `${id}:${line.ownerCode}:${line.productCode}`);
  const lock = useSubmitLock();
  const save = useSaveCycleReading();
  useFormErrors(save.error, form);
  const packages = Form.useWatch('packages', form);
  // P19：聚合层明盘按账面比例建议（100 克舍入）；零账面不折算，必须手工填写实际重量。
  const canSuggest = current.snapshot.packages > 0;
  const [mode, setMode] = useState<WeightMode>(() =>
    line.actual ? 'manual' : line.snapshot.packages > 0 ? 'auto' : 'manual',
  );
  // 重开已存值视为手填：初始化不覆盖保存吨数；只有显式「恢复默认」才重新折算。
  const [touched, setTouched] = useState(false);
  function suggestedTonnes(value: unknown): number | undefined {
    const count = Number(value);
    if (value === undefined || value === null || !Number.isInteger(count) || count < 0) return undefined;
    const grams = estimatedWeightGrams(
      current.snapshot.weightGrams,
      current.snapshot.packages,
      count,
    );
    return grams === null ? undefined : gramsToTonnes(grams);
  }
  function restoreDefault() {
    const next = suggestedTonnes(form.getFieldValue('packages'));
    if (next === undefined) return;
    setMode('estimated');
    setTouched(true);
    form.setFieldValue('tonnes', next);
    draft.change();
  }
  function onValuesChange(changed: Record<string, unknown>) {
    if ('packages' in changed) {
      setTouched(true);
      if (mode !== 'manual') {
        const next = suggestedTonnes(changed.packages);
        if (next !== undefined) form.setFieldValue('tonnes', next);
      }
    }
    if ('tonnes' in changed) {
      setMode('manual');
      setTouched(true);
    }
    draft.change();
  }
  async function refresh() {
    try {
      setCurrent(await request(cycleLineKeyPath(id, line), cycleCountLineSchema));
      setRefreshError(null);
      save.reset();
    } catch (error) {
      // 刷新失败时保留输入；只更新“已保存值/版本”基准。
      setRefreshError(error);
    }
  }
  async function submit(values: Values, advance = false) {
    try {
      await save.mutateAsync({
        id,
        input: {
          ownerCode: line.ownerCode,
          productCode: line.productCode,
          actual: { packages: Number(values.packages), weightGrams: tonnesDeltaToGrams(Number(values.tonnes)) },
          expectedRevision: current.revision,
          weightSource: submitWeightSource(mode, touched, current.weightSource),
        },
      });
      draft.saved();
      if (advance && onSaved) onSaved(true);
      else onClose();
      return true;
    } catch {
      return false;
    }
  }
  const sourceText =
    mode !== 'manual'
      ? copy.reading.weightSourceEstimated
      : !touched && current.weightSource === 'estimated'
        ? copy.reading.weightSaved
        : copy.reading.weightSourceManual;
  const packagesCount = Number(packages);
  const canRestore =
    canSuggest &&
    packages !== undefined &&
    packages !== null &&
    Number.isInteger(packagesCount) &&
    packagesCount >= 0;
  return (
    <Drawer
      open
      title={copy.reading.title(line.productName)}
      size={500}
      onClose={lock.busy || save.isPending ? undefined : () => void draft.leave(onClose)}
      closable={{ disabled: lock.busy || save.isPending }}
      mask={{ closable: false }}
      keyboard={!lock.busy && !save.isPending}
    >
      <p>
        {copy.reading.system}：{current.snapshot.packages} 包 / {tonnes(current.snapshot.weightGrams)} 吨
      </p>
      <p>
        {copy.reading.saved}：
        {current.actual ? `${current.actual.packages} 包 / ${tonnes(current.actual.weightGrams)} 吨` : '未录入'}
      </p>
      <Alert type="info" showIcon title={copy.reading.savedHint} />
      {save.error && (
        <RequestError
          error={save.error}
          description={copy.reading.staleHint}
          action={<Button onClick={() => void refresh()}>{copy.reading.refresh}</Button>}
        />
      )}
      {refreshError !== null && (
        <RequestError
          error={refreshError}
          description={copy.reading.refreshFailed}
          action={<Button onClick={() => void refresh()}>{copy.reading.refresh}</Button>}
        />
      )}
      <ProForm<Values>
        form={form}
        onValuesChange={(changed) => onValuesChange(changed as Record<string, unknown>)}
        onFinish={(values) => lock.run(() => submit(values))}
        loading={lock.busy || save.isPending}
        disabled={lock.busy || save.isPending}
        initialValues={
          current.actual
            ? { packages: current.actual.packages, tonnes: gramsToTonnes(current.actual.weightGrams) }
            : {}
        }
        submitter={{
          submitButtonProps: lock.button,
          resetButtonProps: false,
          searchConfig: { submitText: lock.text('保存实盘') },
          render: (_, dom) => (
            <Space key="submitter" size={8}>
              {dom}
              <Button
                key="advance"
                disabled={lock.busy || save.isPending}
                onClick={() =>
                  void form
                    .validateFields()
                    .then((values) => lock.run(() => submit(values, true)))
                    .catch(() => undefined)
                }
              >
                {copy.reading.saveAndNext}
              </Button>
            </Space>
          ),
        }}
      >
        <ProFormDigit
          name="packages"
          label={copy.reading.packages}
          rules={[{ required: true, message: copy.reading.packagesRequired }]}
          fieldProps={{ min: 0, max: 2_147_483_647, precision: 0, autoFocus: true }}
        />
        <ProFormDigit
          name="tonnes"
          label={copy.reading.tonnes}
          rules={[{ required: true, message: copy.reading.tonnesRequired }]}
          fieldProps={{ min: 0, max: 99_999_999.9999, precision: 4, step: 0.0001 }}
          extra={canSuggest ? copy.reading.tonnesHint : copy.reading.tonnesManualHint}
        />
        <div
          style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBlockEnd: 12 }}
          data-testid="cycle-weight-source"
        >
          <span>
            {copy.reading.weightSourceLabel}：{sourceText}
          </span>
          {canSuggest && (
            <Button
              size="small"
              type="link"
              data-testid="cycle-weight-restore"
              disabled={lock.busy || save.isPending || !canRestore}
              onClick={restoreDefault}
            >
              {copy.reading.restoreDefault}
            </Button>
          )}
        </div>
      </ProForm>
    </Drawer>
  );
}
