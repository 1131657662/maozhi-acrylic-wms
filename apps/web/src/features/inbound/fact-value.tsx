import { useEffect, useState } from 'react';
import { OverflowText } from '../../components/OverflowText';

/**
 * P15-D：往来方长值换行完整显示，不再一律省略；只有极端长值（>WRAP_MAX_CHARS）
 * 才退回单行省略 + 悬停/键盘查看，避免单个值把摘要撑高（摘要高度需 ≤ 90px）。
 *
 * P21 F-01：1280 双宽下 7 项等分后，20 字符柜号/多趟「等N辆」会多折一行把
 * .object-facts 撑到 98/112px。1280 档对超过 COMPACT_WRAP_MAX_CHARS 的值采用既有
 * OverflowText 单行 + 完整查看（悬停/键盘），保持原文可见、不缩字号、不隐藏/删字段；
 * 1440 仍沿用原阈值与完整换行显示。
 */
const WRAP_MAX_CHARS = 40;
const COMPACT_WRAP_MAX_CHARS = 16;
const COMPACT_QUERY = '(max-width: 1280px)';

export function useCompactFacts(): boolean {
  const [compact, setCompact] = useState(() =>
    typeof window === 'undefined' ? false : window.matchMedia(COMPACT_QUERY).matches,
  );
  useEffect(() => {
    const media = window.matchMedia(COMPACT_QUERY);
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return compact;
}

export function FactValue({ value, compact }: { value: string; compact: boolean }) {
  const long = value.length > (compact ? COMPACT_WRAP_MAX_CHARS : WRAP_MAX_CHARS);
  return long ? <OverflowText text={value} /> : value;
}
