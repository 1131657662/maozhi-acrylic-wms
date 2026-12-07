import { Tag } from 'antd';
import { useOwnerCapabilityOverview } from './use-owner-capability';

/**
 * 单据只读提示：优先显示单据绑定版本（接口提供 capabilityVersionNo 时）；
 * 未提供时只显示货主当前作业设置并明确「已建单据按建单时版本」，不冒充旧单版本。
 */
export function OwnerCapabilityTag({
  ownerCode,
  boundVersionNo,
  boundVersionProvided = false,
}: {
  ownerCode?: string | null;
  boundVersionNo?: number | null;
  boundVersionProvided?: boolean;
}) {
  const query = useOwnerCapabilityOverview(ownerCode ?? '', Boolean(ownerCode));
  if (!ownerCode) return null;
  if (boundVersionProvided)
    return (
      <Tag>
        作业设置 {boundVersionNo ? `v${boundVersionNo}` : '历史未配置（系统默认）'}
      </Tag>
    );
  if (query.isLoading || query.isError) return null;
  const configured = query.data?.configured && query.data.current;
  return (
    <Tag>
      货主当前作业设置 {configured ? `v${query.data!.current!.versionNo}` : '系统默认'} · 已建单据按建单时版本
    </Tag>
  );
}
