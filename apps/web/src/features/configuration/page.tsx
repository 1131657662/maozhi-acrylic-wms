import { SettingOutlined } from '@ant-design/icons';
import { Tabs } from 'antd';
import { useSearchParams } from '@umijs/max';
import { useState, type ReactNode } from 'react';
import { PageShell } from '../../components/ui';
import { CustomFieldTable } from '../master-data/custom-fields/custom-field-table';
import { configurationCopy as t } from './copy';
import { DictionaryPanel } from '../master-data/dictionaries/dictionary-panel';
import { NumberingRulesPanel } from './numbering-rules';
import { ConfigurationPageActionsContext } from './page-actions';

const defaultTab = 'dictionaries';
const tabKeys = ['dictionaries', 'fields', 'numbering'] as const;
type ConfigurationTab = (typeof tabKeys)[number];
/** P23-17：字段页签的六个 URL 参数；离开字段页时清理，避免带到字典/编号页或回切残留。 */
const FIELD_PARAMS = ['objectType', 'dataType', 'status', 'keyword', 'page', 'pageSize'] as const;

function resolveTab(value: string | null): ConfigurationTab {
  return tabKeys.includes(value as ConfigurationTab) ? (value as ConfigurationTab) : defaultTab;
}

/** 业务配置（P11/P23 B）：业务字典 / 字段配置 / 单据编号规则；页签写 `?tab=`，默认字典不写参。 */
export function ConfigurationPage() {
  const [search, setSearch] = useSearchParams();
  const [headerActions, setHeaderActions] = useState<ReactNode>(null);
  const activeTab = resolveTab(search.get('tab'));
  function changeTab(key: string) {
    const params = new URLSearchParams(search);
    if (key === defaultTab) params.delete('tab');
    else params.set('tab', key);
    // 手动切页签不继承字段筛选参数；字段/编号页按当前页签重建自己的条件。
    for (const fieldParam of FIELD_PARAMS) params.delete(fieldParam);
    setSearch(params);
  }
  return (
    <PageShell title={t.title} icon={<SettingOutlined />} description={t.description} actions={headerActions}>
      <ConfigurationPageActionsContext.Provider value={setHeaderActions}>
        <Tabs
          activeKey={activeTab}
          onChange={changeTab}
          items={[
            {
              key: 'dictionaries',
              label: t.dictionaries,
              children: <DictionaryPanel active={activeTab === 'dictionaries'} />,
            },
            {
              key: 'fields',
              label: t.fields,
              children: <CustomFieldTable active={activeTab === 'fields'} />,
            },
            {
              key: 'numbering',
              label: t.numbering,
              children: <NumberingRulesPanel active={activeTab === 'numbering'} />,
            },
          ]}
        />
      </ConfigurationPageActionsContext.Provider>
    </PageShell>
  );
}
