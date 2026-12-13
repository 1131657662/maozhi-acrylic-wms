import { useEffect, useState } from 'react';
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

interface Values {
  packages: number;
  tonnes: number;
}

function roundTo100Grams(grams: number): number {
  return Math.round(grams / 100) * 100;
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
  const [tonnesEdited, setTonnesEdited] = useState(false);
  const packages = Form.useWatch('packages', form);
  useEffect(() => {
    if (tonnesEdited || packages === undefined || packages === null) return;
    if (current.snapshot.packages === 0) return;
    const grams = roundTo100Grams((current.snapshot.weightGrams / current.snapshot.packages) * Number(packages));
    form.setFieldValue('tonnes', Number(gramsToTonnes(grams).toFixed(4)));
  }, [packages, tonnesEdited, current.snapshot, form]);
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
        onValuesChange={(changed) => {
          draft.change();
          if ('tonnes' in changed) setTonnesEdited(true);
        }}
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
          extra="吨数默认按系统比例折算并可手工覆盖；零库存必须明确填 0。"
        />
      </ProForm>
    </Drawer>
  );
}
