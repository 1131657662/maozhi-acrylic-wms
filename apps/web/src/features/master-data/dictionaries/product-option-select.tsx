import { useState } from 'react';
import { Button, Divider, Flex, Input, Select, Typography } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import type { MasterOption, MasterOptionType } from '@wms/contracts';
import { useIsAdmin } from '../../auth/role-gate';
import { spacing } from '../../../theme/design-tokens';
import { ApiError } from '../../../api/errors';
import { OptionEditor } from './option-editor';
import { useMasterOptionList } from './use-option-list';
import { dictionaryCopy as t } from './copy';

/**
 * 商品表单的字典下拉（P11/P23-08）：启用项 + 显式「新建字典项」；旧库未应用 058 时降级为自由文本并提示。
 * 加载与失败分开（“正在加载”/失败原因 + 重试）；未改动的历史自由文本保持原值，不在保存时静默清洗。
 */
export function ProductOptionSelect({
  type,
  value,
  onChange,
  disabled,
  id,
  onRequestCreate,
}: {
  type: MasterOptionType;
  value?: string | null;
  onChange?: (value: string | null) => void;
  disabled?: boolean;
  id?: string;
  /** P15-B：在商品抽屉内改为抽屉内步骤，不叠第二层抽屉。 */
  onRequestCreate?: () => void;
}) {
  const admin = useIsAdmin();
  const [creating, setCreating] = useState(false);
  const query = useMasterOptionList({ type, status: 'active' });
  const options = query.data?.items ?? [];
  const notReady = query.error instanceof ApiError && query.error.code === 'SCHEMA_NOT_MIGRATED';
  const loading = query.isLoading;
  const failed = Boolean(query.error) && !notReady;
  if (notReady) {
    return (
      <Flex vertical gap={spacing[4]}>
        <Input
          id={id}
          value={value ?? ''}
          disabled={disabled}
          maxLength={100}
          onChange={(event) => onChange?.(event.target.value || null)}
        />
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {t.notReady}
        </Typography.Text>
      </Flex>
    );
  }
  return (
    <>
      <Select
        id={id}
        value={value ?? undefined}
        disabled={disabled}
        showSearch
        allowClear
        loading={loading}
        status={failed ? 'error' : undefined}
        placeholder={loading ? t.optionSelect.loading : failed ? t.optionSelect.loadFailed : undefined}
        optionFilterProp="label"
        options={options.map((option) => ({ value: option.name, label: option.name }))}
        notFoundContent={
          loading ? (
            <Typography.Text type="secondary">{t.optionSelect.loading}</Typography.Text>
          ) : failed ? (
            <Flex vertical align="center" gap={spacing[4]} style={{ padding: spacing[8] }}>
              <Typography.Text type="secondary">{t.optionSelect.loadFailed}</Typography.Text>
              <Button size="small" onMouseDown={(event) => event.preventDefault()} onClick={() => void query.refetch()}>
                {t.optionSelect.retry}
              </Button>
            </Flex>
          ) : options.length === 0 ? (
            <Typography.Text type="secondary">{t.optionSelect.noOptions}</Typography.Text>
          ) : undefined
        }
        onChange={(next) => onChange?.(next ?? null)}
        popupRender={(menu) =>
          admin ? (
            <>
              {menu}
              <Divider style={{ margin: `${spacing[4]}px 0` }} />
              <Button
                type="link"
                aria-label={t.newOption}
                icon={<PlusOutlined aria-hidden />}
                onClick={() => (onRequestCreate ? onRequestCreate() : setCreating(true))}
              >
                {t.newOption}
              </Button>
            </>
          ) : (
            menu
          )
        }
      />
      {!onRequestCreate && creating && (
        <OptionEditor
          type={type}
          editing={null}
          onClose={() => setCreating(false)}
          onSaved={(option: MasterOption) => {
            setCreating(false);
            onChange?.(option.name);
          }}
        />
      )}
    </>
  );
}
