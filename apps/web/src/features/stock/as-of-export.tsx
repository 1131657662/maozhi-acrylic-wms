import { useState } from 'react';
import { Button, Select, Space } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import { RequestError } from '../../components/RequestError';
import { asOfCopy } from './as-of-copy';
import type { AsOfParams } from './as-of-keys';
import { useAsOfExport, type AsOfFormat } from './use-as-of-export';

const FORMAT_OPTIONS = [
  { value: 'xlsx', label: 'XLSX' },
  { value: 'csv', label: 'CSV' },
];

/** 导出按最近一次查询条件直链下载；超出单文件上限等失败按普通请求错误展示。 */
export function AsOfExport({ params, disabled }: { params: AsOfParams; disabled: boolean }) {
  const [format, setFormat] = useState<AsOfFormat>('xlsx');
  const { mutate, isPending, error } = useAsOfExport();
  return (
    <Space orientation="vertical" align="end" size={8}>
      <Space size={8}>
        <Select<AsOfFormat>
          aria-label={asOfCopy.exportFormat}
          value={format}
          options={FORMAT_OPTIONS}
          onChange={setFormat}
          style={{ width: 96 }}
        />
        <Button
          icon={<DownloadOutlined />}
          loading={isPending}
          disabled={disabled || isPending}
          onClick={() => mutate({ params, format })}
        >
          {asOfCopy.export}
        </Button>
      </Space>
      {error && <RequestError error={error} />}
    </Space>
  );
}
