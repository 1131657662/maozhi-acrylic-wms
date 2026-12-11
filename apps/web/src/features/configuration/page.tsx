import { SettingOutlined } from '@ant-design/icons';
import { Tabs } from 'antd';
import { useSearchParams } from '@umijs/max';
import { PageShell } from '../../components/ui';
import { CustomFieldTable } from '../master-data/custom-fields/custom-field-table';
import { configurationCopy as t } from './copy';
import { DictionaryPanel } from '../master-data/dictionaries/dictionary-panel';
import { NumberingRulesPanel } from './numbering-rules';

const defaultTab = 'dictionaries';
const tabKeys = ['dictionaries', 'fields', 'numbering'] as const;
type ConfigurationTab = (typeof tabKeys)[number];

function resolveTab(value: string | null): ConfigurationTab {
  return tabKeys.includes(value as ConfigurationTab) ? (value as ConfigurationTab) : defaultTab;
}

/** 业务配置（P11）：业务字典 / 字段配置 / 单据编号规则；页签写 `?tab=`，默认字典不写参。 */
export function ConfigurationPage() {
  const [search, setSearch] = useSearchParams();
  const activeTab = resolveTab(search.get('tab'));
  function changeTab(key: string) {
    const params = new URLSearchParams(search);
    if (key === defaultTab) params.delete('tab');
    else params.set('tab', key);
    setSearch(params);
  }
  return (
    <PageShell title={t.title} icon={<SettingOutlined />} description={t.description}>
      <Tabs
        activeKey={activeTab}
        onChange={changeTab}
        items={[
          { key: 'dictionaries', label: t.dictionaries, children: <DictionaryPanel /> },
          { key: 'fields', label: t.fields, children: <CustomFieldTable /> },
          { key: 'numbering', label: t.numbering, children: <NumberingRulesPanel /> },
        ]}
      />
    </PageShell>
  );
}
