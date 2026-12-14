import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormErrors } from '../../components/use-form-errors';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { businessCopy } from '../../business-copy';
import { useState } from 'react';
import { Form, Alert, Button, Checkbox, Drawer, Space } from 'antd';
import { ProForm, ProFormDigit } from '@ant-design/pro-components';
import { tonnes, publicStocktakeLinesSchema, type PublicStocktakeLine } from '@wms/contracts';
import { gramsToTonnes, tonnesDeltaToGrams } from '../../lib/weight-input';
import { useSaveReading } from './use-save-reading';
import { request } from '../../api/client';
import { stocktakePageCopy as copy } from './copy';
import { estimatedWeightGrams, submitWeightSource, type WeightMode } from './weight-estimate';

export function ReadingDrawer({
  id,
  line,
  onClose,
  onSaved,
}: {
  id: string;
  line: PublicStocktakeLine;
  onClose: () => void;
  onSaved?: (advance: boolean) => void;
}) {
  const [current, setCurrent] = useState(line),
    [reloadError, setReloadError] = useState('');
  const [zeroConfirmed, setZeroConfirmed] = useState(false);
  const { mutateAsync: save, isPending: isSaving, error: saveError } = useSaveReading();
  const [form] = Form.useForm();
  const draft = useFormDraft(form, `stocktake-reading`, `${id}:${line.productCode}`);
  const lock = useSubmitLock();
  useFormErrors(saveError, form);
  const packages = Form.useWatch('packages', form);
  const zeroEntered = packages !== undefined && packages !== null && Number(packages) === 0;
  // P19（P19_SPEC §4.7）：明盘聚合层行才提供比例建议；隐藏盲盘、零账面行必须手工填写。
  const visibleLine = current.visibility === 'visible' ? current : undefined;
  const canSuggest = Boolean(visibleLine && visibleLine.snapshot.packages > 0);
  const [mode, setMode] = useState<WeightMode>(() =>
    line.actual ? 'manual' : line.visibility === 'visible' && line.snapshot.packages > 0 ? 'auto' : 'manual',
  );
  // 重开已存值视为手填：不自动覆盖保存值；只有显式「恢复默认」才重新折算。
  const [touched, setTouched] = useState(false);
  function suggestedTonnes(value: unknown): number | undefined {
    if (!visibleLine) return undefined;
    const count = Number(value);
    if (value === undefined || value === null || !Number.isInteger(count) || count < 0) return undefined;
    const grams = estimatedWeightGrams(
      visibleLine.snapshot.weightGrams,
      visibleLine.snapshot.packages,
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
      const data = await request(
        `/stocktakes/${id}/lines?keyword=${encodeURIComponent(line.productCode)}`,
        publicStocktakeLinesSchema,
      );
      const found = data.items.find((r) => r.productCode === line.productCode);
      if (found) setCurrent(found);
      setReloadError('');
    } catch (e) {
      setReloadError(e instanceof Error ? e.message : '刷新失败，请重试');
    }
  }
  async function submit(v: { packages: number; tonnes: number }, advance = false) {
    try {
      await save({
        id,
        productCode: line.productCode,
        input: {
          expectedRevision: current.revision,
          actual: { packages: v.packages, weightGrams: tonnesDeltaToGrams(v.tonnes) },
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
      ? copy.reading.weightEstimated
      : !touched && current.weightSource === 'estimated'
        ? copy.reading.weightSaved
        : copy.reading.weightManual;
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
      title={`实盘录入 · ${line.productName}`}
      size={480}
      onClose={isSaving ? undefined : () => void draft.leave(onClose)}
      keyboard={!isSaving}
      mask={{ closable: false }}
    >
      {current.visibility === 'visible' && (
        <p>
          {businessCopy.stocktakeReadingDrawer1}
          {current.snapshot.packages} 包 / {tonnes(current.snapshot.weightGrams)} 吨
        </p>
      )}
      <p>
        当前已保存：
        {current.actual ? `${current.actual.packages} 包 / ${tonnes(current.actual.weightGrams)} 吨` : '未录入'}
      </p>
      {(saveError || reloadError) && (
        <Alert
          type="error"
          title={reloadError || saveError?.message}
          description="输入保留。数据冲突时先刷新已保存值，核对后再重试。"
          action={<Button onClick={() => void refresh()}>刷新已保存值</Button>}
        />
      )}
      <ProForm<{ packages: number; tonnes: number }>
        form={form}
        onValuesChange={(changed) => onValuesChange(changed as Record<string, unknown>)}
        onFinish={(values) => lock.run(() => submit(values))}
        loading={lock.busy || isSaving}
        disabled={lock.busy || isSaving}
        initialValues={line.actual ? { packages: line.actual.packages, tonnes: line.actual.weightGrams / 1000000 } : {}}
        submitter={{
          submitButtonProps: { ...lock.button, disabled: lock.busy || isSaving || (zeroEntered && !zeroConfirmed) },
          resetButtonProps: false,
          searchConfig: { submitText: lock.text('保存实盘') },
          render: (_, dom) => (
            <Space key="submitter" size={8}>
              {dom}
              <Button
                key="advance"
                disabled={lock.busy || isSaving || (zeroEntered && !zeroConfirmed)}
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
          label="实盘包数"
          rules={[{ required: true }]}
          fieldProps={{ min: 0, max: 2147483647, precision: 0, autoFocus: true }}
        />
        <ProFormDigit
          name="tonnes"
          label="实盘总吨数"
          rules={[{ required: true }]}
          fieldProps={{ min: 0, max: 99999999.9999, precision: 4, step: 0.0001 }}
          extra={canSuggest ? copy.reading.tonnesHint : copy.reading.tonnesManualHint}
        />
        <div
          style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBlockEnd: 12 }}
          data-testid="stocktake-weight-source"
        >
          <span>
            {copy.reading.weightSourceLabel}：{sourceText}
          </span>
          {canSuggest && (
            <Button
              size="small"
              type="link"
              data-testid="stocktake-weight-restore"
              disabled={lock.busy || isSaving || !canRestore}
              onClick={restoreDefault}
            >
              {copy.reading.restoreDefault}
            </Button>
          )}
        </div>
      </ProForm>
      {zeroEntered && (
        <div data-testid="stocktake-zero-confirm" style={{ display: 'grid', gap: 8 }}>
          <Alert type="warning" showIcon title="请先核对该行实盘为零。" />
          <Checkbox checked={zeroConfirmed} onChange={(event) => setZeroConfirmed(event.target.checked)}>
            已确认该行现场为零
          </Checkbox>
        </div>
      )}
    </Drawer>
  );
}
