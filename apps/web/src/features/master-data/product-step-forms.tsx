import { Button, Flex, Form, Input, InputNumber, Switch } from 'antd';
import { MASTER_OPTION_MEMO_MAX, MASTER_OPTION_NAME_MAX, type MasterOptionType } from '@wms/contracts';
import { spacing } from '../../theme/design-tokens';
import { masterCopy as t } from './copy';
import { dictionaryCopy } from './dictionaries/copy';

/**
 * P15-B：商品抽屉内的单步表单（分类 / 字典项）。
 * 只渲染字段与操作条，保存逻辑留在商品抽屉，保证同时只有一个 `.ant-drawer`。
 */
export function CategoryStepFields() {
  return (
    <>
      <Form.Item
        name="code"
        label={t.code}
        rules={[
          { required: true, whitespace: true, message: '请填写分类编码' },
          { max: 64, message: '分类编码最多 64 个字符' },
          { pattern: /^[a-zA-Z0-9_-]+$/, message: '分类编码只能包含字母、数字、下划线或短横线' },
        ]}
      >
        <Input autoFocus maxLength={64} placeholder="例如：FIBER" />
      </Form.Item>
      <Form.Item name="name" label={t.name} rules={[{ required: true, whitespace: true, message: '请填写分类名称' }]}>
        <Input maxLength={200} placeholder="例如：腈纶短纤" />
      </Form.Item>
    </>
  );
}

export function OptionStepFields({ type }: { type: MasterOptionType }) {
  return (
    <>
      <Form.Item
        name="name"
        label={dictionaryCopy.name}
        rules={[{ required: true, whitespace: true, message: dictionaryCopy.nameRequired }]}
      >
        <Input
          autoFocus
          maxLength={MASTER_OPTION_NAME_MAX}
          showCount
          placeholder={dictionaryCopy.namePlaceholder}
          aria-label={`${dictionaryCopy.typeLabels[type]}${dictionaryCopy.name}`}
        />
      </Form.Item>
      <Form.Item name="displayOrder" label={dictionaryCopy.displayOrder} extra={dictionaryCopy.displayOrderHint}>
        <InputNumber precision={0} min={0} controls={false} style={{ width: '100%' }} />
      </Form.Item>
      <Form.Item name="active" label={dictionaryCopy.status} valuePropName="checked">
        <Switch checkedChildren={dictionaryCopy.active} unCheckedChildren={dictionaryCopy.inactive} />
      </Form.Item>
      <Form.Item name="memo" label={dictionaryCopy.memo}>
        <Input.TextArea
          maxLength={MASTER_OPTION_MEMO_MAX}
          showCount
          rows={3}
          placeholder={dictionaryCopy.memoPlaceholder}
        />
      </Form.Item>
    </>
  );
}

export function StepActions({
  busy,
  onBack,
  onSave,
}: {
  busy: boolean;
  onBack: () => void;
  onSave: () => void;
}) {
  return (
    <Flex justify="flex-end" gap="small" style={{ marginTop: spacing[16] }}>
      <Button onClick={onBack} disabled={busy}>
        {t.backToProduct}
      </Button>
      <Button type="primary" loading={busy} onClick={onSave}>
        {t.saveAndReturnProduct}
      </Button>
    </Flex>
  );
}
