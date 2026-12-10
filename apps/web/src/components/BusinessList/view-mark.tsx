import { theme } from 'antd';
import { viewCopy } from './view-copy';

/** 默认视图标记：主色 `★` + 文本「默认」，两项都要（不只靠颜色/图标）；读屏文案「默认视图」。 */
export function DefaultRankMark({ active }: { active: boolean }) {
  const { token } = theme.useToken();
  if (!active) return null;
  return (
    <>
      <span role="img" aria-label={viewCopy.defaultAria} style={{ color: token.colorPrimary, marginInlineStart: 6 }}>
        ★
      </span>
      <span data-testid="default-view-mark" style={{ color: token.colorPrimary, marginInlineStart: 4 }}>
        {viewCopy.defaultTag}
      </span>
    </>
  );
}

export function ViewOptionLabel({ name, isDefault }: { name: string; isDefault: boolean }) {
  return (
    <span>
      {name}
      <DefaultRankMark active={isDefault} />
    </span>
  );
}
