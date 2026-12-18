import { useRef } from 'react';
import { auditCategoryOptions } from './category-options';
import { auditCopy as t } from './text';

/**
 * P22 分类条：全部 / 业务操作 / 账号与安全 / 配置变更，放在结果之前；
 * role=tablist/tab + aria-selected，Tab 进入后方向键与 Home/End 切换；选中写入 URL category（全部不传）。
 */
export function AuditCategoryBar({
  value,
  onChange,
}: {
  value: string | undefined;
  onChange: (value: string) => void;
}) {
  const options = auditCategoryOptions(t.categoryAll);
  const current = value && options.some((option) => option.value === value) ? value : '';
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === current),
  );
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (index: number) => {
    const next = options[(index + options.length) % options.length]!;
    onChange(next.value);
    refs.current[options.indexOf(next)]?.focus();
  };
  return (
    <div role="tablist" aria-label={t.categoryLabel} className="audit-category-bar">
      {options.map((option, index) => (
        <button
          key={option.value || 'all'}
          ref={(node) => {
            refs.current[index] = node;
          }}
          type="button"
          role="tab"
          className="audit-category-tab"
          aria-selected={option.value === current}
          tabIndex={index === selectedIndex ? 0 : -1}
          onClick={() => onChange(option.value)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowRight') {
              event.preventDefault();
              move(selectedIndex + 1);
            } else if (event.key === 'ArrowLeft') {
              event.preventDefault();
              move(selectedIndex - 1);
            } else if (event.key === 'Home') {
              event.preventDefault();
              move(0);
            } else if (event.key === 'End') {
              event.preventDefault();
              move(options.length - 1);
            }
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
