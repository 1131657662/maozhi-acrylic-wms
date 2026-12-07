import { Tag } from 'antd';
import { useOwnerCapabilityOverview } from './use-owner-capability';

/**
 * 单据只读提示：展示货主当前作业设置，并明确「已建单据仍按建单时版本」。
 * 详情接口暂不返回单据绑定的 capabilityVersionNo（T2 已知差异），因此这里不冒充旧单版本。
 */
export function OwnerCapabilityTag({ ownerCode }: { ownerCode?: string | null }) {
  const query = useOwnerCapabilityOverview(ownerCode ?? '', Boolean(ownerCode));
  if (!ownerCode || query.isLoading || query.isError) return null;
  const configured = query.data?.configured && query.data.current;
  return (
    <Tag>
      货主当前作业设置 {configured ? `v${query.data!.current!.versionNo}` : '系统默认'} · 已建单据按建单时版本
    </Tag>
  );
}
